# CodeDefend

> **Free & Open Source (MIT)** — Prove you actually understand your AI-written Pull Requests in **60 seconds**, with client-side code slicing, secret redaction, BYOK / Local Ollama AI, and signed PR badges.

[![CI](https://github.com/rudrak2005/Code-Defend/actions/workflows/ci.yml/badge.svg)](https://github.com/rudrak2005/Code-Defend/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/Live_Demo-code--defend.vercel.app-10B981.svg)](https://code-defend.vercel.app)
[![Edge Worker](https://img.shields.io/badge/Edge_Worker-Cloudflare_Workers-10B981.svg)](https://codedefend.rudrakk2005.workers.dev/health)
![PR Badge Sample](https://codedefend.rudrakk2005.workers.dev/badge/rudrak2005/Code-Defend/1.svg)

**[Live App](https://code-defend.vercel.app)** · **[Try 1-Click Demo](https://code-defend.vercel.app/defend/pending?demo=1)** · **[BYOK Guide](https://code-defend.vercel.app/docs/byok)** · **[Local Ollama Guide](https://code-defend.vercel.app/docs/ollama)** · **[Badge Verifier](https://code-defend.vercel.app/verify/demo)** · **[Contributing](CONTRIBUTING.md)**

---

## Live Demo

| Service                 | URL                                                                           | Notes                                                              |
| ----------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **Web App**             | https://code-defend.vercel.app                                                | Next.js 15 app hosted on Vercel                                    |
| **Zero-Login Demo**     | https://code-defend.vercel.app/defend/pending?demo=1                          | No GitHub login and no API key required                            |
| **Edge Worker Health**  | https://codedefend.rudrakk2005.workers.dev/health                             | Cloudflare Worker (`Hono`) health endpoint                         |
| **Sample PR Badge SVG** | https://codedefend.rudrakk2005.workers.dev/badge/rudrak2005/Code-Defend/1.svg | Dynamic SVG badge (`pending` / `verified` / `outdated` / `failed`) |

---

## Why CodeDefend?

AI coding agents write more PRs than ever, which makes it easy to merge code you cannot explain or debug when it breaks. CodeDefend turns every PR into a focused **60-second defense** so you build real understanding — without locking your code into another SaaS platform.

### Key Features

- **1-Click Demo Mode:** Test the full flow immediately with a sample PR — no login, no database, and no API key needed.
- **Client-Side AST Slicing (`web-tree-sitter` WASM):** Parses TypeScript, TSX, JavaScript, and Python inside a browser Web Worker (`< 150ms` for 1,000+ lines).
- **Auto-Detect Changed Lines & Complexity Ranking:** Paste any full GitHub PR URL — changed files and functions are detected automatically and ranked by risk/complexity (`auth`, `jwt`, `sql`, `crypto`, `middleware`).
- **Two-Stage Secret Redaction:** Regex + Shannon entropy (`H(X) > 4.2`) masks API keys and tokens locally with a preview banner **before** sending slices to an AI model.
- **3 Focused Questions + Hidden 15s Curveball:** Refresh-locked via `sessionStorage`, with a progress bar (`Choose code > Answer > Result`) and WCAG-extendable timers (`60s -> 120s`, `15s -> 30s`).
- **Voice or Equal-Weight Text Mode:** Browser `MediaRecorder` with RMS silence trimming, AST-biased STT (`gemini-3.5-transcribe` / `gpt-transcribe` — deprecated Whisper/4o models blocked), mic test before the timer starts, and a 10-second editable Hinglish transcript step.
- **4-Axis Rubric Grader (`temperature: 0.1`):** Deterministic score (`0.25 Intent + 0.25 Edge Cases + 0.30 Curveball + 0.20 Security`), pass gate `overall >= 75 && curveball >= 60`, with anti-bias rules for Hinglish / Indian English / grammar.
- **Prompt Injection Hardening:** Untrusted code, comments, and answers are isolated inside XML delimiters with strict anti-injection grading rules.
- **Weekly Revision (`ts-fsrs`):** Tracks weak concepts as normalized tags and enables a 5-minute revision drill when items are due.
- **Signed Badges & Commit-Bound PR Status:** `Ed25519` JWS proofs bound to the authenticated DB session and commit SHA, public `/.well-known/jwks.json`, `/verify/[slug]` verifier, dynamic OG proof cards (`/proof/[slug]`, `/api/og/[slug]`), sticky PR bot comments, and automatic `outdated` badge marking on new commits (`synchronize`).
- **10 Free Hosted Credits + Unlimited BYOK / Ollama:** New accounts start with **10 free hosted defenses** (server-side rate limited with atomic credit deduction). Bring your own Gemini/OpenAI key (encrypted in `IndexedDB` via Web Crypto `AES-GCM`), or run **100% offline with Local Ollama**.

---

## How to Use

### Option 1: Try the Demo (Fastest — 10 seconds)

1. Open **[code-defend.vercel.app/defend/pending?demo=1](https://code-defend.vercel.app/defend/pending?demo=1)**.
2. Review the sample PR diff and hidden-secret preview.
3. Answer the questions using **text** or **voice** before the timer runs out.
4. See your **score per area**, explanation of what was missed, a stronger sample answer, and recommended next action.

### Option 2: Defend a Real GitHub PR

1. Open **[code-defend.vercel.app](https://code-defend.vercel.app)** and click **Sign in with GitHub**.
2. Complete the one-time consent screen to unlock your **10 free hosted credits** (or configure your own key in `/settings`).
3. On the **Dashboard**, paste a full GitHub PR URL (e.g. `https://github.com/owner/repo/pull/12`).
4. CodeDefend auto-detects the changed files, slices the trickiest functions locally, and masks detected secrets.
5. Check the rules, run the optional mic test (or pick text mode), and start your 60-second defense.
6. After passing, share your **signed badge** link (`/proof/<slug>`) or verify any badge at `/verify/<slug>`.

### Option 3: Bring Your Own API Key (Unlimited Runs)

1. Open `/settings` after signing in.
2. Paste your **Gemini API key** (with a direct link to Google AI Studio) and optional **OpenAI key** for voice transcription.
3. Keys are stored **encrypted on your device** (`AES-GCM` in `IndexedDB`, never `localStorage`) and sent via the `X-BYOK-Key` header without consuming hosted credits.

### Option 4: Local Ollama Mode (Offline / NDA Repos)

1. Start Ollama with CORS allowed for your web app origin:

   ```bash
   # macOS / Linux
   OLLAMA_ORIGINS="https://code-defend.vercel.app" ollama serve

   # Windows PowerShell
   $env:OLLAMA_ORIGINS="https://code-defend.vercel.app"; ollama serve
   ```

   _(For local dev, replace the origin with `http://localhost:3000`. The `/docs/ollama` page auto-fills your live origin.)_

2. Pull a local coding model:

   ```bash
   ollama pull qwen2.5-coder:7b
   ```

3. Open `/settings` -> expand **Advanced** -> enable **Local Ollama Mode**. Probes and grading stay on `localhost:11434`, and cloud speech-to-text is blocked while offline mode is active.

---

## Architecture

```mermaid
flowchart LR
    U["Developer Browser"] -->|"AST WASM + Secret Redaction"| W["apps/web (Next.js 15 on Vercel)"]
    U -.->|"Optional offline mode"| O["Local Ollama (localhost:11434)"]
    W -->|"Auth + Postgres (Pooler :6543)"| S["Supabase"]
    W -->|"Rate Limits"| R["Upstash Redis"]
    W -->|"PR Webhooks + Check Runs + Comments"| G["GitHub App"]
    W -->|"POST /v1/badge/update (X-Badge-Secret)"| E["apps/edge-worker (Hono on Cloudflare)"]
    E -->|"GET /badge/:owner/:repo/:pr.svg"| G
    E -->|"Cron 0 0 */3 * * (Keep-Alive Read)"| S
```

### Monorepo Structure

```text
codedefend/
├── apps/
│   ├── web/                # Next.js 15 App Router (UI, API routes, GitHub OAuth & webhooks, OG cards)
│   └── edge-worker/        # Hono Cloudflare Worker (BYOK CORS proxy, SVG badges, 3-day DB keep-alive cron)
├── packages/
│   ├── ast-engine/         # web-tree-sitter WASM parser, scope slicer, complexity ranker, secret redactor
│   ├── db/                 # Drizzle ORM schema, Supabase pooler client & RLS SQL policies
│   └── rubric/             # Probe generator, AST-biased STT, 4-axis grader, ts-fsrs, Ed25519 JWS
├── tests/
│   ├── accuracy-fixtures/  # Golden PR diffs, synthetic secrets, Hinglish STT & rubric benchmarks
│   └── week3-integration.test.ts
└── .github/workflows/ci.yml
```

### Tech Stack

| Layer                  | Technology                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------- |
| **Web App**            | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons        |
| **Edge Worker**        | Cloudflare Workers, Hono 4, Wrangler 4, Cron Triggers                               |
| **AST & Redaction**    | `web-tree-sitter` (WASM Web Worker), regex + Shannon entropy redactor               |
| **Database & Auth**    | Supabase (PostgreSQL + GitHub OAuth), Drizzle ORM, `postgres.js` (`prepare: false`) |
| **AI & Revision**      | Gemini API, OpenAI API, Local Ollama (`localhost:11434`), `ts-fsrs`                 |
| **Rate Limit & Cache** | Upstash Redis REST API (in-memory fallback for local dev)                           |
| **Verification**       | Vitest, ESLint, Prettier, TypeScript strict mode, GitHub Actions CI                 |

---

## Privacy & Security

- **What CodeDefend stores:** Account metadata, PR/repo identifiers, commit SHA, rubric scores, normalized revision tags, security audit hashes, and signed proof JWS tokens.
- **What CodeDefend does NOT store:** Raw source code, full PR diffs, raw voice recordings, or plaintext BYOK API keys.
- **Honest third-party AI note:** Redacted code slices and answers sent to Gemini/OpenAI follow that provider's API retention terms. For NDA or strict offline repositories, use **Local Ollama Mode**.
- **Security controls:** Strict CSP headers (`'wasm-unsafe-eval'`, `worker-src 'self' blob:`, `'unsafe-eval'` dev-only), HSTS, `X-Frame-Options: DENY`, IP-based rate limits, fail-closed `BADGE_UPDATE_SECRET` (`503` if unset, constant-time compare), server-side proof signing tied strictly to DB-owned passed sessions, `DELETE /api/v1/account` erasure endpoint, and Sentry PII scrubbing.

---

## Self-Hosting & Local Development

### Prerequisites

- Node.js `>= 20`
- `pnpm >= 9`
- Free [Supabase](https://supabase.com) project (PostgreSQL + GitHub Auth)
- _(Optional)_ [Gemini API key](https://aistudio.google.com/apikey), OpenAI API key, [Upstash Redis](https://upstash.com), [Cloudflare Workers](https://workers.cloudflare.com) account, and [Ollama](https://ollama.com)

### 1. Clone and install

```bash
git clone https://github.com/rudrak2005/Code-Defend.git
cd Code-Defend
pnpm install
```

### 2. Configure environment variables

Copy `.env.example` to:

- `apps/web/.env.local` (Next.js web app)
- `apps/edge-worker/.dev.vars` (Cloudflare Worker local dev)

#### Environment Variables Reference

| Variable                        | App                   | Purpose                                                                                               |
| ------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`           | `web`                 | Public site URL (no trailing slash; e.g. `http://localhost:3000` or `https://code-defend.vercel.app`) |
| `NEXT_PUBLIC_EDGE_WORKER_URL`   | `web`                 | Public Cloudflare Worker URL                                                                          |
| `EDGE_WORKER_URL`               | `web`                 | Server-side Cloudflare Worker URL for badge sync                                                      |
| `NEXT_PUBLIC_SUPABASE_URL`      | `web`                 | Supabase project URL                                                                                  |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `web`                 | Supabase public anon key                                                                              |
| `SUPABASE_URL`                  | `edge-worker`         | Supabase project URL (exact name required by Worker)                                                  |
| `SUPABASE_SERVICE_ROLE_KEY`     | `web` + `edge-worker` | Server-only Supabase service role key                                                                 |
| `DATABASE_URL`                  | `web`                 | Postgres URL — **use Supabase Transaction Pooler (port `6543`) on IPv4/Vercel**                       |
| `GITHUB_APP_ID`                 | `web`                 | GitHub App ID (PR checks, comments, webhooks)                                                         |
| `GITHUB_APP_CLIENT_ID`          | `web` / Supabase      | GitHub OAuth Client ID                                                                                |
| `GITHUB_APP_CLIENT_SECRET`      | `web` / Supabase      | GitHub OAuth Client Secret                                                                            |
| `GITHUB_APP_PRIVATE_KEY`        | `web`                 | GitHub App PEM private key (escaped `\n` single-line supported)                                       |
| `GITHUB_WEBHOOK_SECRET`         | `web`                 | GitHub webhook HMAC secret                                                                            |
| `UPSTASH_REDIS_REST_URL`        | `web` + `edge-worker` | Distributed rate limiting & badge cache                                                               |
| `UPSTASH_REDIS_REST_TOKEN`      | `web` + `edge-worker` | Upstash REST token                                                                                    |
| `GEMINI_API_KEY`                | `web` + `edge-worker` | Hosted free trial Gemini key (never exposed to browser)                                               |
| `OPENAI_API_KEY`                | `web` + `edge-worker` | Optional OpenAI key for hosted STT                                                                    |
| `BADGE_UPDATE_SECRET`           | `web` + `edge-worker` | Shared random secret (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)     |
| `ED25519_PRIVATE_KEY_JWK`       | `web`                 | Optional Ed25519 private JWK for `/api/v1/proof/sign`                                                 |
| `ED25519_PUBLIC_KEY_JWK`        | `web`                 | Optional Ed25519 public JWK for `/.well-known/jwks.json`                                              |

### 3. Push database schema & RLS policies

```bash
pnpm --filter @codedefend/db exec drizzle-kit push
```

Then run `packages/db/src/rls.sql` in the **Supabase SQL Editor** to enable Row-Level Security on all tables.

### 4. Run locally

```bash
# Terminal 1 — Next.js Web App (http://localhost:3000)
pnpm --filter @codedefend/web dev

# Terminal 2 — Cloudflare Edge Worker (http://localhost:8787)
pnpm --filter @codedefend/edge-worker dev
```

### 5. Deploy to Production (Vercel + Cloudflare Workers)

This monorepo splits hosting cleanly between the two apps:

1. **Cloudflare Worker (`apps/edge-worker`):**
   - Set **Root directory / Path** to `apps/edge-worker` (or deploy via `pnpm --filter @codedefend/edge-worker exec wrangler deploy`).
   - Add `ENVIRONMENT=production`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `GEMINI_API_KEY`, and `BADGE_UPDATE_SECRET` under **Settings -> Runtime variables and secrets** (not build-time vars).
   - Includes a **`0 0 */3 * *`** Cron Trigger (UTC) that runs a single lightweight `GET /rest/v1/users?select=id&limit=1` read query every 3 days to keep free-tier Supabase projects from auto-pausing.
2. **Vercel (`apps/web`):**
   - Import the repo with **Root Directory** set to `apps/web` and Framework Preset `Next.js`.
   - Set `NEXT_PUBLIC_*` vars as **Config** and secrets as **Secret**; use the **Supabase Transaction Pooler (`:6543`)** URL for `DATABASE_URL` (Vercel functions cannot reach IPv6-only `:5432` direct hosts).
   - After deploy, set `NEXT_PUBLIC_APP_URL` to your Vercel URL and redeploy once.
3. **Update OAuth & Webhook URLs:**
   - **Supabase -> Authentication -> URL Configuration:** Site URL `https://<your-domain>`, Redirect URL `https://<your-domain>/auth/callback`.
   - **GitHub App:** Homepage URL `https://<your-domain>`, Webhook URL `https://<your-domain>/api/webhooks/github`.
   - **GitHub OAuth Redirect URI:** Keep Supabase's callback (`https://<project-ref>.supabase.co/auth/v1/callback`).

---

## Testing & Verification

```bash
pnpm test                         # Full Vitest suite (unit, accuracy & integration tests)
pnpm lint                         # ESLint across workspace
pnpm typecheck                    # Strict TypeScript checks across all packages
pnpm format:check                 # Prettier formatting check
pnpm --filter @codedefend/web build
```

---

## Key Endpoints

### Web App (`apps/web`)

- `/` — Landing page
- `/defend/pending?demo=1` — Zero-login interactive demo
- `/dashboard` — Start a defense, recent defenses, revision queue, credits left
- `/defend/[sessionId]` — Guided defense flow (`Choose code > Answer > Result`)
- `/settings` — BYOK Gemini/OpenAI keys, collapsed Local Ollama mode, account deletion
- `/proof/[slug]` & `/verify/[slug]` — Public proof card & badge verifier
- `/.well-known/jwks.json` — Public Ed25519 JWKS
- `/api/webhooks/github` — GitHub App webhook (`opened`, `synchronize`, PR comments & check runs)

### Edge Worker (`apps/edge-worker`)

- `GET /health` — Service health JSON
- `POST /v1/llm/proxy` — Stateless CORS proxy for BYOK/trial AI calls with rate limiting
- `GET /badge/:owner/:repo/:pr.svg` — Dynamic SVG badge (`?v=<sha>` cache busting)
- `POST /v1/badge/update` — Secret-protected badge state updater (`X-Badge-Secret`)

---

## Contributing

Contributions, bug reports, golden PR fixtures, additional language grammars, and Hinglish/multilingual rubric benchmarks are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a PR.

## License

Released under the [MIT License](LICENSE) — free to use, fork, modify, self-host, and contribute.
