# Contributing to CodeDefend

Thanks for helping make **CodeDefend** better! This project is **MIT-licensed** and open to everyone.

## Ground Rules

1. **Zero Raw Code / Zero Raw Audio Retention:** Never persist user source code, PR diffs, transcripts, or voice recordings in PostgreSQL or logs.
2. **Never Commit Secrets:** Keep `.env`, `.env.local`, `.dev.vars`, `*.pem`, and real API keys out of Git. Always use synthetic/fragmented test fixtures.
3. **No Deprecated STT Models:** Do not re-introduce `whisper-1` or `gpt-4o-transcribe`. Use `gemini-3.5-transcribe` or `gpt-transcribe`.
4. **BYOK Security:** Never store API keys in `localStorage` or send them in URL query strings.

## Local Checks Before Opening a PR

```bash
pnpm format
pnpm lint
pnpm typecheck
pnpm test
pnpm --filter @codedefend/web build
```

## Ideas for First Contributions

- Additional `web-tree-sitter` grammars (Go, Rust, Java)
- More golden PR diffs and synthetic secret fixtures in `tests/accuracy-fixtures/`
- Live browser E2E tests (Playwright) for voice/text defense flows
- Improved Hinglish & multilingual STT/rubric fairness benchmarks
