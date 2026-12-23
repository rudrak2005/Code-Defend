"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AstWorkerParseSummary,
  AstWorkerRequest,
  AstWorkerResponse,
  PackedSliceOutput,
} from "@codedefend/ast-engine";

interface PendingRequest {
  resolve: (value: AstWorkerResponse) => void;
  reject: (reason: Error) => void;
}

export function useAstParser() {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<string, PendingRequest>>(new Map());
  const counterRef = useRef(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const worker = new Worker(new URL("../workers/ast.worker.ts", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;
    const pendingMap = pendingRef.current;

    worker.onmessage = (event: MessageEvent<AstWorkerResponse>) => {
      const response = event.data;
      const pending = pendingMap.get(response.id);
      if (!pending) return;
      pendingMap.delete(response.id);
      if (response.ok) {
        pending.resolve(response);
      } else {
        pending.reject(new Error(response.error));
      }
    };

    worker.onerror = (event) => {
      for (const [, pending] of pendingMap) {
        pending.reject(new Error(event.message || "AST Web Worker error"));
      }
      pendingMap.clear();
    };

    const initId = `init-${++counterRef.current}`;
    const initMessage: AstWorkerRequest = { id: initId, type: "INIT", wasmBasePath: "/wasm" };
    pendingMap.set(initId, {
      resolve: () => setReady(true),
      reject: () => setReady(false),
    });
    worker.postMessage(initMessage);

    return () => {
      worker.terminate();
      workerRef.current = null;
      pendingMap.clear();
    };
  }, []);

  const parseFile = useCallback(
    async (filePath: string, code: string): Promise<AstWorkerParseSummary> => {
      const worker = workerRef.current;
      if (!worker) {
        throw new Error("AST Web Worker is not initialized");
      }

      const id = `parse-${++counterRef.current}`;
      const request: AstWorkerRequest = { id, type: "PARSE", filePath, code };

      const response = await new Promise<AstWorkerResponse>((resolve, reject) => {
        pendingRef.current.set(id, { resolve, reject });
        worker.postMessage(request);
      });

      if (!response.ok || response.type !== "PARSE") {
        throw new Error(response.ok ? "Unexpected worker response type" : response.error);
      }

      return response.result;
    },
    [],
  );

  const sliceFile = useCallback(
    async (
      filePath: string,
      code: string,
      changedLines: number[],
      maxTokens?: number,
    ): Promise<PackedSliceOutput> => {
      const worker = workerRef.current;
      if (!worker) {
        throw new Error("AST Web Worker is not initialized");
      }

      const id = `slice-${++counterRef.current}`;
      const request: AstWorkerRequest = {
        id,
        type: "SLICE",
        filePath,
        code,
        changedLines,
        maxTokens,
      };

      const response = await new Promise<AstWorkerResponse>((resolve, reject) => {
        pendingRef.current.set(id, { resolve, reject });
        worker.postMessage(request);
      });

      if (!response.ok || response.type !== "SLICE") {
        throw new Error(response.ok ? "Unexpected worker response type" : response.error);
      }

      return response.result;
    },
    [],
  );

  return { ready, parseFile, sliceFile };
}
