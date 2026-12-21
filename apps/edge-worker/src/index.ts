import { Hono } from "hono";
import { cors } from "hono/cors";

export interface Env {
  ENVIRONMENT?: string;
}

const app = new Hono<{ Bindings: Env }>();

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "X-BYOK-Key", "X-Use-Trial"],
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

export default app;
