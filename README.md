# CodeDefend

> **Free & Open Source (MIT)** — Verify you actually understand AI-assisted Pull Requests with a **60-second Proof-of-Understanding defense**, client-side `web-tree-sitter` WASM slicing, BYOK / Local Ollama AI, and **Ed25519-signed PR badges**.

[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](LICENSE)

---

## Why CodeDefend?

AI coding agents now author a large share of Pull Requests, making it easy to ship code you cannot explain or debug under pressure. CodeDefend plugs into your GitHub PR workflow to build real understanding in 60 seconds — **without storing raw source code or voice recordings on a server**.

- **Client-side AST Slicing (`web-tree-sitter` WASM):** Parses TypeScript, TSX, JavaScript, and Python inside a browser Web Worker (`< 150ms` for 1,000+ lines).
- **Cognitive Complexity Ranking:** Prioritizes the trickiest / security-sensitive functions (`auth`, `jwt`, `sql`, `crypto`, `middleware`) and packs top slices into `<= 1,500` tokens.
- **Two-Stage Secret Redaction:** Regex + Shannon entropy (`H(X) > 4.2`) strips API keys and tokens locally before any LLM call.
- **3 Surgical Probes + Hidden 15s Curveball:** Instant reveal (`< 100ms`), refresh-locked via `sessionStorage`, WCAG extendable timers (`60s -> 120s`, `15s -> 30s`).
- **Voice or Equal-Prestige Text Mode:** Cross-browser `MediaRecorder` + RMS VAD silence trimming + AST-biased STT (`gemini-3.5-transcribe` / `gpt-transcribe`, **deprecated Whisper/4o models blocked**) + 10-second editable Hinglish transcript screen.
- **4-Axis Rubric Judge (`temperature: 0.1`):** Deterministic math (`0.25 Intent + 0.25 Edge Cases + 0.30 Curveball + 0.20 Security`), pass gate `overall >= 75 && curveball >= 60`, explicit zero-penalty anti-bias for Hinglish / Indian English / grammar.
- **FSRS Spaced Repetition (`ts-fsrs`):** Tracks weak concepts as normalized kebab-case tags for weekly 5-minute drills.
- **Ed25519 Cryptographic Proof Cards & PR SVG Badges:** RFC 8037 `EdDSA` JWS signatures, public `/.well-known/jwks.json`, `/verify/[slug]` verifier, dynamic `1200x630` OG Proof Cards (`/proof/[slug]`, `/api/og/[slug]`) with **private repo anonymization**, and cached Edge SVG badges (`?v=<commit_sha>` Camo busting).
- **100% Free & Self-Hostable:** Use your own key (**AES-GCM 256 encrypted `IndexedDB`**, never `localStorage`) or run **100% offline with Local Ollama** (`localhost:11434`).

---

## Privacy & Security Contract

1. **Zero Raw Code / Zero Raw Audio Retention:** Only metadata, commit SHA, rubric JSON scores, normalized FSRS tags, and Ed25519 JWS signatures are stored.
2. **Zero Plaintext API Keys:** BYOK keys are encrypted with a non-extractable Web Crypto `AES-GCM` key in `IndexedDB` (or kept in session memory only).
3. **DPDP Act 2023 Ready:** Includes `DELETE /api/v1/account` (Rule 8 erasure with cascade delete + anonymized Rule 6 audit log).
4. **Hardened CSP & Headers:** Allows `'wasm-unsafe-eval'` and `worker-src 'self' blob:` in production (keeping `'unsafe-eval'` dev-only), `X-Frame-Options: DENY`, HSTS, and Sentry PII scrubbing (`scrubEventForObservability`).

---

## Monorepo Architecture

```text
codedefend/
├── apps/
│   ├── web/                # Next.js 15 App Router (UI, API routes, GitHub OAuth & Webhooks, OG Cards)
│   └── edge-worker/        # Hono.js Cloudflare Worker (Stateless BYOK CORS proxy + cached SVG badges)
├── packages/
│   ├── ast-engine/         # web-tree-sitter WASM parser, scope slicer, complexity ranker, secret redactor
│   ├── db/                 # Drizzle ORM schema, Supabase pooler client & RLS SQL policies
│   └── rubric/             # Zod probe generator, AST-biased STT, 4-axis grader, ts-fsrs, Ed25519 JWS
└── tests/
    └── accuracy-fixtures/  # Golden PR diffs, synthetic secrets, Hinglish STT & rubric benchmarks
```

---

## Quickstart (Self-Host Locally)

### Prerequisites

- Node.js `>= 20`
- `pnpm >= 9`
- A free [Supabase](https://supabase.com) project (PostgreSQL + GitHub OAuth)
- _(Optional)_ A Gemini API key, OpenAI API key, or local [Ollama](https://ollama.com) (`qwen2.5-coder:7b`)
- _(Optional)_ Upstash Redis (for distributed rate limiting & badge caching; falls back to in-memory locally)

### 1. Install dependencies

```bash
git clone https://github.com/rudrak2005/Code-Defend.git
cd Code-Defend
pnpm install
```

### 2. Configure environment variables

Copy `.env.example` into:

- `.env` (database URL & public app URLs)
- `apps/web/.env.local` (Supabase, GitHub App, optional `GEMINI_API_KEY`, optional `ED25519_*` JWKs)
- `apps/edge-worker/.dev.vars` (optional Upstash & AI trial keys)

> **GitHub Sign-In Tip:** Use a **GitHub OAuth App** (`https://github.com/settings/applications/new`) with callback URL `https://<your-project>.supabase.co/auth/v1/callback` in Supabase Auth → Providers → GitHub. Use a separate **GitHub App** if you want automated PR webhooks and Check Runs.

### 3. Push database schema & RLS policies

```bash
pnpm --filter @codedefend/db exec drizzle-kit push
```

Then run `packages/db/src/rls.sql` in your Supabase SQL Editor to enable Row-Level Security on all tables.

### 4. Start the apps

```bash
# Terminal 1: Next.js Web App (http://localhost:3000)
pnpm --filter @codedefend/web dev

# Terminal 2: Cloudflare Edge Worker (http://localhost:8787)
pnpm --filter @codedefend/edge-worker dev
```

### 5. Local Ollama NDA Mode (Zero Cloud Calls)

```bash
# macOS / Linux
OLLAMA_ORIGINS="http://localhost:3000" ollama serve

# Windows PowerShell
$env:OLLAMA_ORIGINS="http://localhost:3000"; ollama serve
```

Then pull a coding model and enable **NDA Local Mode** in `/settings`:

```bash
ollama pull qwen2.5-coder:7b
```

---

## Testing & Verification

```bash
pnpm test             # Full Vitest suite (unit, accuracy & Week 1–3 integration gates)
pnpm lint             # ESLint across workspace
pnpm typecheck        # Strict TypeScript checks
pnpm format:check     # Prettier formatting check
pnpm --filter @codedefend/web build
```

---

## Contributing

Contributions, bug reports, golden PR fixtures, and Hinglish/multilingual rubric test cases are welcome! Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a PR.

## License

Released under the [MIT License](LICENSE). Anyone is free to use, fork, modify, self-host, and contribute.
