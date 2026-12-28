"use client";

import { GripHorizontal } from "lucide-react";
import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type UIEvent,
} from "react";
import { cn } from "@/lib/utils";

type TokenKind = "plain" | "keyword" | "type" | "string" | "comment" | "number" | "fn";

interface Token {
  kind: TokenKind;
  value: string;
}

const TS_KEYWORDS = new Set([
  "async",
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "from",
  "function",
  "if",
  "implements",
  "import",
  "in",
  "instanceof",
  "interface",
  "let",
  "new",
  "null",
  "of",
  "return",
  "static",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "type",
  "typeof",
  "undefined",
  "var",
  "void",
  "while",
]);

const TS_TYPES = new Set([
  "Array",
  "boolean",
  "Date",
  "Error",
  "Map",
  "number",
  "object",
  "Promise",
  "Record",
  "RegExp",
  "Set",
  "string",
  "unknown",
  "any",
  "never",
]);

const PY_KEYWORDS = new Set([
  "and",
  "as",
  "assert",
  "async",
  "await",
  "break",
  "class",
  "continue",
  "def",
  "del",
  "elif",
  "else",
  "except",
  "False",
  "finally",
  "for",
  "from",
  "global",
  "if",
  "import",
  "in",
  "is",
  "lambda",
  "None",
  "nonlocal",
  "not",
  "or",
  "pass",
  "raise",
  "return",
  "True",
  "try",
  "while",
  "with",
  "yield",
]);

const TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: "text-[var(--text)]",
  keyword: "text-[var(--accent)] font-medium",
  type: "text-[var(--text)] font-medium",
  string: "text-[var(--warning)]",
  comment: "text-[var(--text-muted)] italic",
  number: "text-[var(--danger)]",
  fn: "text-[var(--text)]",
};

function tokenizeLine(line: string, isPython: boolean): Token[] {
  const tokens: Token[] = [];
  const keywords = isPython ? PY_KEYWORDS : TS_KEYWORDS;
  let i = 0;

  while (i < line.length) {
    const ch = line[i] ?? "";
    const next = line[i + 1] ?? "";

    // Comments
    if ((!isPython && ch === "/" && next === "/") || (isPython && ch === "#")) {
      tokens.push({ kind: "comment", value: line.slice(i) });
      break;
    }

    // Strings
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === "\\") {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      tokens.push({ kind: "string", value: line.slice(i, j) });
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[0-9._xXa-fA-F]/.test(line[j] ?? "")) {
        j += 1;
      }
      tokens.push({ kind: "number", value: line.slice(i, j) });
      i = j;
      continue;
    }

    // Identifiers & keywords
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_$]/.test(line[j] ?? "")) {
        j += 1;
      }
      const word = line.slice(i, j);
      if (keywords.has(word)) {
        tokens.push({ kind: "keyword", value: word });
      } else if (!isPython && TS_TYPES.has(word)) {
        tokens.push({ kind: "type", value: word });
      } else if (line[j] === "(") {
        tokens.push({ kind: "fn", value: word });
      } else {
        tokens.push({ kind: "plain", value: word });
      }
      i = j;
      continue;
    }

    // Punctuation / whitespace
    let j = i + 1;
    while (j < line.length && !/[A-Za-z0-9_$'"`/#]/.test(line[j] ?? "")) {
      j += 1;
    }
    tokens.push({ kind: "plain", value: line.slice(i, j) });
    i = j;
  }

  return tokens;
}

const MIN_EDITOR_HEIGHT = 200;
const MAX_EDITOR_HEIGHT = 680;
const DEFAULT_EDITOR_HEIGHT = 340;
const LINE_HEIGHT_PX = 24;

export interface CodeEditorProps {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  filePath?: string;
  changedLines?: number[];
  ariaLabel?: string;
  className?: string;
}

export function CodeEditor({
  id,
  value,
  onChange,
  filePath = "file.ts",
  changedLines = [],
  ariaLabel = "Code snippet editor",
  className,
}: CodeEditorProps) {
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dragStartRef = useRef<{ y: number; height: number } | null>(null);
  const [editorHeight, setEditorHeight] = useState(DEFAULT_EDITOR_HEIGHT);

  const isPython = filePath.trim().toLowerCase().endsWith(".py");
  const lines = useMemo(() => value.split("\n"), [value]);
  const changedSet = useMemo(() => new Set(changedLines), [changedLines]);
  const highlightedLines = useMemo(
    () => lines.map((line) => tokenizeLine(line, isPython)),
    [lines, isPython],
  );

  function syncScroll(event: UIEvent<HTMLTextAreaElement>): void {
    const target = event.currentTarget;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = target.scrollTop;
      highlightRef.current.scrollLeft = target.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = target.scrollTop;
    }
  }

  function handleResizeStart(event: PointerEvent<HTMLButtonElement>): void {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = { y: event.clientY, height: editorHeight };
  }

  function handleResizeMove(event: PointerEvent<HTMLButtonElement>): void {
    if (!dragStartRef.current) return;
    const delta = event.clientY - dragStartRef.current.y;
    const next = Math.min(
      MAX_EDITOR_HEIGHT,
      Math.max(MIN_EDITOR_HEIGHT, dragStartRef.current.height + delta),
    );
    setEditorHeight(next);
  }

  function handleResizeEnd(): void {
    dragStartRef.current = null;
  }

  function handleResizeKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setEditorHeight((h) => Math.min(MAX_EDITOR_HEIGHT, h + 32));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setEditorHeight((h) => Math.max(MIN_EDITOR_HEIGHT, h - 32));
    }
  }

  const sharedCodeStyle = {
    fontFamily:
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
    fontSize: "14px",
    lineHeight: `${LINE_HEIGHT_PX}px`,
    tabSize: 2,
    padding: "16px",
  } as const;

  return (
    <div
      className={cn(
        "min-w-0 overflow-hidden rounded-[8px] border border-[var(--border)] bg-[var(--background)] transition-colors",
        "focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2 text-xs text-[var(--text-muted)]">
        <span className="truncate font-mono text-[var(--text)]">{filePath || "untitled.ts"}</span>
        <div className="flex shrink-0 items-center gap-3">
          {changedLines.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[var(--accent)]">
              <span className="h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
              {changedLines.length} changed
            </span>
          ) : null}
          <span>{isPython ? "Python" : "TypeScript / JavaScript"}</span>
        </div>
      </div>

      <div className="relative flex min-w-0" style={{ height: `${editorHeight}px` }}>
        {/* Line number gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          data-testid="code-editor-gutter"
          className="w-12 shrink-0 select-none overflow-hidden border-r border-[var(--border)] bg-[var(--background)] text-right font-mono tabular-nums"
          style={{
            fontSize: "13px",
            lineHeight: `${LINE_HEIGHT_PX}px`,
            paddingTop: "16px",
            paddingBottom: "16px",
          }}
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const isChanged = changedSet.has(lineNum);
            return (
              <span
                key={lineNum}
                className={cn(
                  "block pr-3",
                  isChanged
                    ? "border-l-2 border-[var(--accent)] bg-[var(--accent-surface)] font-semibold text-[var(--accent)]"
                    : "text-[var(--text-muted)]",
                )}
                style={{ height: `${LINE_HEIGHT_PX}px` }}
              >
                {lineNum}
              </span>
            );
          })}
        </div>

        {/* Synchronized highlight layer + transparent editable textarea */}
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <pre
            ref={highlightRef}
            aria-hidden="true"
            data-testid="code-editor-highlight"
            className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre"
            style={sharedCodeStyle}
          >
            {highlightedLines.map((lineTokens, idx) => {
              const lineNum = idx + 1;
              const isChanged = changedSet.has(lineNum);
              return (
                <div
                  key={lineNum}
                  className={cn(
                    "min-w-max",
                    isChanged ? "-mx-4 bg-[var(--accent-surface)] px-4" : "",
                  )}
                  style={{ height: `${LINE_HEIGHT_PX}px` }}
                >
                  {lineTokens.length === 0 ? (
                    <span> </span>
                  ) : (
                    lineTokens.map((tok, tokIdx) => (
                      <span key={tokIdx} className={TOKEN_CLASSES[tok.kind]}>
                        {tok.value}
                      </span>
                    ))
                  )}
                </div>
              );
            })}
            {/* Trailing blank line keeps scroll height aligned with textarea */}
            <div style={{ height: "16px" }} />
          </pre>

          <textarea
            ref={textareaRef}
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onScroll={syncScroll}
            aria-label={ariaLabel}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            data-testid="code-editor-textarea"
            className="absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre border-0 bg-transparent text-transparent caret-[var(--accent)] outline-none"
            style={sharedCodeStyle}
          />
        </div>
      </div>

      {/* Controlled resize bar so container, gutter, and textarea stay locked together */}
      <button
        type="button"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize code editor height"
        title="Drag to resize editor height"
        aria-valuemin={MIN_EDITOR_HEIGHT}
        aria-valuemax={MAX_EDITOR_HEIGHT}
        aria-valuenow={editorHeight}
        onPointerDown={handleResizeStart}
        onPointerMove={handleResizeMove}
        onPointerUp={handleResizeEnd}
        onPointerCancel={handleResizeEnd}
        onKeyDown={handleResizeKeyDown}
        className="flex h-6 w-full cursor-ns-resize items-center justify-center border-t border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-muted)] transition-colors hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
      >
        <GripHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
