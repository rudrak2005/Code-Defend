import { Hono } from "hono";
import { cors } from "hono/cors";
import { handleBadgeGet, handleBadgeUpdate, type BadgeEnv } from "./badge";
import { handleLlmProxy, type Env } from "./proxy";

export type { BadgeEnv, Env };

const app = new Hono<{ Bindings: BadgeEnv }>();

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: [
      "Content-Type",
      "Authorization",
      "X-BYOK-Key",
      "X-Use-Trial",
      "X-LLM-Provider",
      "X-LLM-Model",
      "X-LLM-Endpoint",
    ],
  }),
);

app.get("/health", (c) => {
  return c.json(
    {
      status: "ok",
      service: "codedefend-edge-worker",
      timestamp: new Date().toISOString(),
    },
    200,
  );
});

app.post("/v1/llm/proxy", (c) => handleLlmProxy(c));
app.get("/badge/:owner/:repo/:pr", (c) => handleBadgeGet(c));
app.post("/v1/badge/update", (c) => handleBadgeUpdate(c));

export default app;
