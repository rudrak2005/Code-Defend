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

export interface KeepAliveResult {
  ok: boolean;
  skipped?: boolean;
  status?: number;
  error?: string;
}

/**
 * Sends a single lightweight read query (`limit=1`, `select=id`) to Supabase PostgREST
 * on a 3-day Cron Trigger so the free-tier database does not auto-pause after 7 days idle.
 */
export async function pingSupabaseKeepAlive(
  env: BadgeEnv,
  cron = "manual",
  fetchFn: typeof fetch = fetch,
): Promise<KeepAliveResult> {
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceKey) {
    console.info(
      JSON.stringify({
        event: "supabase_keepalive",
        skipped: true,
        reason: "missing_env",
        cron,
      }),
    );
    return { ok: false, skipped: true };
  }

  try {
    const res = await fetchFn(`${supabaseUrl}/rest/v1/users?select=id&limit=1`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
      },
    });
    console.info(
      JSON.stringify({
        event: "supabase_keepalive",
        ok: res.ok,
        status: res.status,
        cron,
      }),
    );
    return { ok: res.ok, status: res.status };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      JSON.stringify({
        event: "supabase_keepalive",
        ok: false,
        error: message,
        cron,
      }),
    );
    return { ok: false, error: message };
  }
}

export { app };

export default {
  fetch: app.fetch,
  async scheduled(
    controller: ScheduledController,
    env: BadgeEnv,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(pingSupabaseKeepAlive(env, controller.cron));
  },
} satisfies ExportedHandler<BadgeEnv>;
