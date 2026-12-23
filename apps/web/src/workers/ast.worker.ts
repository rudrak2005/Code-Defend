/// <reference lib="webworker" />

import { createAstWorkerHandler, type AstWorkerRequest } from "@codedefend/ast-engine";

const handler = createAstWorkerHandler("/wasm");

self.addEventListener("message", (event: MessageEvent<AstWorkerRequest>) => {
  void handler.handle(event.data).then((response) => {
    self.postMessage(response);
  });
});
