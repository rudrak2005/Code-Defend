import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(__dirname, "apps/web/src"),
      "@codedefend/ast-engine": resolve(__dirname, "packages/ast-engine/src/index.ts"),
      "@codedefend/rubric": resolve(__dirname, "packages/rubric/src/index.ts"),
      "@codedefend/db": resolve(__dirname, "packages/db/src/index.ts"),
    },
  },
  test: {
    globals: true,
    environment: "node",
    include: ["apps/**/*.test.{ts,tsx}", "packages/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
    exclude: ["**/node_modules/**", "**/.next/**", "**/dist/**"],
    testTimeout: 10000,
  },
});
