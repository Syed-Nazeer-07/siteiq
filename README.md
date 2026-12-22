# SiteIQ — AI Website Intelligence & Automated Testing Platform

**Know what breaks. Know what changes. Stay ahead.**

SiteIQ is a production-hardened SaaS platform that unifies Playwright browser-based automated testing, competitor intelligence with noise-filtered visual comparison, scheduled website monitoring, and evidence-backed reporting inside a tenant-isolated workspace architecture.

---

## Product Overview

SiteIQ is built around real execution rather than simulated metrics or placeholder dashboards:

- **Automated Website Testing**: Crawls authorized websites in isolated Playwright browser contexts to detect broken links, non-navigable buttons, broken images, JavaScript console/page exceptions, failed network requests, multi-hop redirect chains, mobile/tablet/desktop layout overflow, WCAG accessibility issues, performance timings, and form/login validation behavior.
- **Natural-Language & Custom Test Suites**: Compiles plain-English instructions (for example: *"Open my website, navigate to the pricing page, verify that the signup button works, and check whether the registration form validates invalid email addresses"*) into guarded, deterministic Playwright execution steps.
- **Live Browser Execution Monitoring**: Streams real viewport PNG/JPEG screenshots, element bounding-box cursor coordinates, current action status, execution timelines, elapsed timer, failure screenshots, and Pause / Resume / Stop controls over low-latency Server-Sent Events (SSE). Explicitly labeled as screenshot-based execution monitoring when video streaming is absent.
- **Competitor Intelligence**: Captures public competitor snapshots while respecting `robots.txt`, strips ephemeral noise (timestamps, relative time strings, tracking IDs, rotating ad labels), classifies meaningful updates (pricing, features, navigation, announcements, positioning, redesigns, tech stack), renders a structured **Pricing Tier Matrix**, computes **screenshot visual delta percentages**, and provides both a **synchronized Before / After Overlay Slider** and **Side-by-Side** comparison view.
- **Persistent Website Monitoring & Visualization**: Executes scheduled checks for HTTP availability, response latency regressions (`LatencyBarChart`), TLS/SSL certificate expiration (`node:tls`), normalized content changes, competitor updates, and test suite regressions with retry policies and notifications.
- **Interactive Analytics & Evidence-Backed Reporting**: Hydrates workspace routes directly via Next.js Server Components with deterministic UTC formatting (`src/lib/format-date.ts`), interactive **TrendLineChart** / **LatencyBarChart** visualizations, multi-period **Report Period Comparison** delta tables, and real PDF (`pdf-lib`) + formula-safe CSV exports referencing exact finding/snapshot IDs.
- **Enterprise Auth & Distributed Controls**: Supports dual-mode local scrypt/HMAC or Supabase Auth with Google OAuth PKCE (`/auth/callback`), mandatory production secret validation (`src/lib/security/env.ts`), 3-tier distributed rate limiting (`src/lib/security/rate-limit.ts`), and concurrent lease-managed browser workers (`worker/index.ts`).

---

## Application Screenshots

### Marketing Landing Page (Light & Dark Themes)

![SiteIQ Landing Page Light](docs/screenshots/landing-light.png)

![SiteIQ Landing Page Dark](docs/screenshots/landing-dark.png)

### Workspace Overview, 2K & Mobile Responsiveness

![SiteIQ Overview Dashboard](docs/screenshots/dashboard-overview.png)

![SiteIQ 2K Overview Dashboard](docs/screenshots/overview-2k.png)

![SiteIQ Mobile Overview](docs/screenshots/mobile-dashboard.png)

### Live Screenshot Execution & Website Monitoring

![SiteIQ Live Execution Monitor](docs/screenshots/live-execution.png)

![SiteIQ Website Monitoring](docs/screenshots/monitoring-view.png)

### Competitor Comparison & Evidence-Backed Reporting

![SiteIQ Competitor Comparison](docs/screenshots/competitor-diff.png)

![SiteIQ Reports View](docs/screenshots/reports-view.png)

![SiteIQ Report Period Comparison](docs/screenshots/reports-compare.png)

---

## Architecture Diagram

```mermaid
flowchart TB
    User["User / Browser (Next.js App Router SSR + Client Hydration)"] -->|"HTTPS + Signed Session / Supabase PKCE"| API["Next.js Server & API Routes"]
    API -->|"3-Tier Rate Limiter (Upstash -> DB -> Memory)"| RL["Rate Limit Guard (429 + Retry-After)"]
    API -->|"Auth & RBAC Guard"| Auth["Auth Layer (scrypt + HMAC / Supabase Auth + Google OAuth)"]
    API -->|"Tenant-Scoped Queries + Batch Lookups"| DB["Database Adapter (SQLite WAL / Supabase Postgres RLS)"]
    API -->|"250ms SSE Stream (/api/runs/[id]/stream)"| User

    Worker["Concurrent Worker Pool (worker/index.ts)"] -->|"FOR UPDATE SKIP LOCKED / Lease Claim + 15s Renew"| DB
    Worker -->|"Stale Lease Crash Recovery + Retry Budget"| DB
    Worker -->|"Provider Interface + AbortController Timeout"| Browser["Playwright Browser Provider (Isolated Contexts)"]
    Browser -->|"SSRF Route Interceptor + Action Guard"| Target["Authorized Websites & Public Competitors"]
    Browser -->|"PNG & Fast JPEG Screenshots"| Storage["Artifact Storage (Local FS / Private Supabase Bucket)"]
    Worker -->|"Untrusted Content Sanitizer"| AI["AI Provider (Gemini / OpenAI / Ollama / Deterministic)"]
    Worker -->|"HTTP / TLS Checks"| Alerts["Notifier (In-App + Optional SMTP / Resend)"]
```

---

## Technology Stack

- **Frontend**: Next.js 16 (App Router + Server Component initial hydration), React 19, TypeScript (strict), Tailwind CSS v4, Lucide Icons, Geist & Geist Mono fonts
- **Backend & Persistence**: Next.js Route Handlers (REST + SSE), Zod validation, SQLite (`node:sqlite` in WAL mode) for zero-config local execution, Supabase PostgreSQL + Row-Level Security + atomic `rate_limits` / `FOR UPDATE SKIP LOCKED` job RPCs + Private Supabase Storage for cloud persistence
- **Rate Limiting**: 3-tier `checkRateLimit` (`UPSTASH_REDIS_REST_*` -> Postgres `check_rate_limit` / SQLite `rate_limits` -> single-node fallback) with RFC `Retry-After` response headers
- **Browser Automation**: Playwright (`BrowserExecutionProvider` abstraction, concurrent multi-job pool, lease heartbeat & recovery, per-run hard timeout abort, optional TinyFish adapter)
- **AI Intelligence**: Provider-independent adapter supporting Gemini REST, OpenAI-compatible APIs, local Ollama, and a zero-dependency Deterministic Evidence Analyzer
- **Reporting & Diffing**: `pdf-lib` PDF generation, RFC 4180 formula-safe CSV export, `diff` line comparison, pricing matrix extraction, and screenshot byte-delta analysis
- **Testing & CI**: Vitest unit/security/engine suite, controlled local HTTP fixture server (`/site-a`, `/site-a/slow-hang`, `/competitor`), Playwright end-to-end verification, GitHub Actions CI

---

## Local Setup Instructions

### Prerequisites

- Node.js 22+ or 24+ (Node 24 recommended for built-in `node:sqlite`)
- npm 10+
- Playwright Chromium browser binaries (`npx playwright install chromium`)

### 1. Install Dependencies

```bash
git clone https://github.com/Syed-Nazeer-07/siteiq.git
cd siteiq
npm install
npx playwright install chromium
```

### 2. Configure Environment

Copy `.env.example` to `.env.local` and supply production secrets when targeting cloud environments:

```bash
cp .env.example .env.local
```

SiteIQ starts in **local-first mode** automatically when Supabase keys are omitted, persisting data in `data/siteiq.db`, screenshots in `data/storage/`, and auto-generated cryptographic development secrets in `data/.local-secrets.json`. In `NODE_ENV=production`, `src/lib/security/env.ts` rejects missing, placeholder, or `<32`-character secrets and fails securely at startup.

### 3. Build or Start Development Server & Worker

Run the web application and the standalone browser worker in separate terminals:

Terminal 1 (Web Application):
```bash
npm run dev
```

Terminal 2 (Concurrent Playwright Worker):
```bash
npm run worker
```

Open `http://localhost:3000`, create an account at `/auth`, complete the guided onboarding wizard, and launch a live test run.

---

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | No | `http://localhost:3000` | Public application base URL & OAuth callback origin |
| `SESSION_SECRET` | Prod | Auto-generated in dev (`data/.local-secrets.json`) | Required 32+ char secret in production for signing session tokens |
| `CREDENTIALS_ENCRYPTION_KEY` | Prod | Auto-generated in dev (`data/.local-secrets.json`) | Required 32+ char secret in production for AES-256-GCM credential encryption |
| `NEXT_PUBLIC_SUPABASE_URL` | Cloud | — | Supabase project URL (enables Supabase PostgreSQL, Auth & Storage) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cloud | — | Supabase anonymous public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Cloud | — | Supabase service role key for worker & server mutations |
| `SUPABASE_STORAGE_BUCKET` | Cloud | `siteiq-artifacts` | Private Supabase Storage bucket name |
| `UPSTASH_REDIS_REST_URL` | Optional | — | Upstash Redis REST URL for edge distributed rate limiting (falls back to DB `rate_limits`) |
| `UPSTASH_REDIS_REST_TOKEN` | Optional | — | Upstash Redis REST token |
| `SITEIQ_DB_PATH` | No | `./data/siteiq.db` | SQLite database file path (local mode) |
| `SITEIQ_STORAGE_DIR` | No | `./data/storage` | Local directory for screenshot artifacts |
| `SITEIQ_BROWSER_PROVIDER` | No | `playwright` | `playwright` or `tinyfish` |
| `PLAYWRIGHT_EXECUTABLE_PATH` | No | Auto-detected | Optional override path to Chromium/Edge binary |
| `TINYFISH_API_KEY` | Optional | — | API key for TinyFish browser provider |
| `SITEIQ_AI_PROVIDER` | No | `auto` | `auto`, `gemini`, `openai`, `ollama`, or `deterministic` |
| `GEMINI_API_KEY` | Optional | — | Google Gemini API key |
| `GEMINI_MODEL` | Optional | `gemini-2.0-flash` | Gemini model identifier |
| `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` | Optional | — | OpenAI-compatible LLM credentials and model (`gpt-4o-mini`) |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | Optional | `http://127.0.0.1:11434` | Local Ollama endpoint and model |
| `RESEND_API_KEY` / `EMAIL_FROM` | Optional | — | Resend transactional email configuration |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Optional | — | Standard SMTP email alerting |
| `SITEIQ_WORKER_POLL_MS` | No | `1500` | Worker queue polling interval in milliseconds |
| `SITEIQ_RUN_TIMEOUT_MS` | No | `120000` | Hard per-run execution timeout in milliseconds |
| `SITEIQ_MAX_CONCURRENT_JOBS` | No | `2` | Maximum concurrent Playwright runs per worker instance |
| `SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS` | Test Only | Empty | Comma-separated hostnames allowed past SSRF checks during local fixture testing only |

---

## Database Setup

### Local Mode (Automatic)

No manual migration required. `SqliteSiteIQDatabase` initializes all normalized tables, composite indexes, lease/retry columns, `rate_limits`, WAL journaling, and foreign keys automatically on startup.

### Supabase PostgreSQL Mode

1. Create a Supabase project and configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
2. Apply both SQL migrations in order via the Supabase SQL Editor or CLI (`supabase db push`):
   - `supabase/migrations/0001_initial_schema.sql`: provisions the 20 normalized domain tables, indexes, tenant-isolation Row-Level Security (RLS) policies, and artifact retention helper.
   - `supabase/migrations/0002_rate_limits_and_worker_reliability.sql`: provisions `public.rate_limits`, atomic `public.check_rate_limit` RPC, job lease/retry/timeout columns, `public.claim_next_test_run` / `public.claim_next_snapshot` (`FOR UPDATE SKIP LOCKED`) RPCs, composite indexes, and the private `siteiq-artifacts` bucket RLS policies.
3. Verify schema readiness and create the private storage bucket automatically:
   ```bash
   npx tsx scripts/setup-supabase.ts
   ```
4. Under Supabase Dashboard -> **Authentication -> Providers**, enable **Google** with your Google Cloud OAuth Client ID/Secret and configure `<NEXT_PUBLIC_APP_URL>/auth/callback` as an allowed Redirect URL.

---

## Browser Worker Setup & TinyFish Evaluation

Long-running Playwright sessions execute inside `worker/index.ts` rather than serverless API routes so execution never hits serverless duration or memory limits.

### Running & Reliability Features

```bash
npm run worker
```

- **Bounded Concurrency**: Executes up to `SITEIQ_MAX_CONCURRENT_JOBS` jobs concurrently inside isolated browser contexts.
- **Lease Renewal & Crash Recovery**: Renews job leases every 15s while running/paused (`renewRunLease`) and sweeps expired worker leases (`recoverStaleRuns`) to automatically re-queue interrupted runs up to `max_retries` or mark them failed when retries are exhausted.
- **Hard Execution Timeouts**: Enforces per-run `timeout_ms` (default `SITEIQ_RUN_TIMEOUT_MS`) using `AbortController` so hanging pages cannot stall the worker queue or falsely complete after abort.

### Containerized Worker Configs

Included manifests target free-tier or low-cost persistent container environments:

- `Dockerfile.worker`: multi-stage Playwright Chromium worker image.
- `render.yaml`: Render free-plan background worker service (`siteiq-playwright-worker`).
- `fly.toml`: Fly.io `siteiq-worker` app configuration (`1gb` shared VM).

```bash
docker build -f Dockerfile.worker -t siteiq-worker .
docker run --env-file .env siteiq-worker
```

### TinyFish Evaluation

SiteIQ implements a provider-independent `BrowserExecutionProvider` interface (`src/lib/browser/provider.ts`) with an optional `TinyFishBrowserProvider` adapter (`src/lib/browser/tinyfish-provider.ts`).

- **Decision**: Playwright remains the default engine (`SITEIQ_BROWSER_PROVIDER=playwright`) because it runs zero-cost in containers and provides direct CDP console/network interception, bounding-box cursor tracking, and computed CSS WCAG contrast evaluation. TinyFish remains pluggable behind the provider interface.

---

## Deployment Instructions

1. **Database & Storage**: Provision Supabase PostgreSQL, apply `0001_initial_schema.sql` and `0002_rate_limits_and_worker_reliability.sql`, then run `npx tsx scripts/setup-supabase.ts`.
2. **Frontend & API (`vercel.json`)**: Deploy the Next.js app to Vercel (`vercel deploy`), configuring `NEXT_PUBLIC_APP_URL`, `SESSION_SECRET`, `CREDENTIALS_ENCRYPTION_KEY` (each 32+ chars), Supabase keys, and optional `UPSTASH_REDIS_REST_*` / AI / email keys in Vercel Environment Variables.
3. **Browser Worker**: Deploy `Dockerfile.worker` via `render.yaml` or `fly.toml` pointing at the same Supabase project so queued runs, competitor snapshots, and scheduled monitors execute persistently.

---

## Security Considerations

- **Hardened Secret Management**: `src/lib/security/env.ts` forbids hardcoded fallback secrets and enforces 32+ character `SESSION_SECRET` and `CREDENTIALS_ENCRYPTION_KEY` in `NODE_ENV=production`.
- **Distributed Rate Limiting**: Critical auth, run trigger, snapshot, and monitor routes enforce `checkRateLimit` (Upstash Redis -> atomic DB RPC/table -> memory fallback) and emit HTTP `429` with `Retry-After` headers.
- **Server-Side Authorization, PKCE OAuth & Tenant Isolation**: Every workspace-scoped API route and SSR page validates session authentication and `workspace_members` role hierarchy (`viewer < member < admin < owner`). Google OAuth completes via server-side PKCE code exchange in `/auth/callback`.
- **SSRF & Redirect Protection**: `src/lib/security/url-validator.ts` restricts schemes to `http`/`https`, rejects embedded URL credentials, blocks loopback, private, link-local, and cloud metadata IPv4/IPv6 ranges, and resolves DNS prior to connection. Playwright contexts enforce `context.route("**/*", ...)` validation on every sub-request and HTTP redirect.
- **Responsible Automation & Prompt Defense**: `src/lib/security/action-guard.ts` blocks destructive actions (checkouts, deletions, outbound messaging) and halts without bypass on CAPTCHA challenges. Website credentials are encrypted with AES-256-GCM and redacted from logs; untrusted webpage text is sanitized before AI inspection; CSV exports neutralize spreadsheet formula prefixes.

---

## Verification

Run typechecking, linting, unit tests (10 tests covering secret validation, scrypt/AES-GCM encryption, SSRF/prompt defense, atomic DB rate limits, batch queries, tenant isolation, and crash recovery), and production build:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Run the 15-part end-to-end Playwright verification suite (spins up the local fixture server with `/site-a`, `/site-a/slow-hang`, `/competitor`, production `next start`, and a concurrent Playwright worker):

```bash
npx tsx tests/e2e/verify-all.ts
```

Verified E2E coverage includes hardened startup config, distributed rate limit `429` + `Retry-After`, tenant isolation, SSRF blocking, 21-finding automated inspection, NL step execution, concurrent browser runs + live Pause/Stop controls, hard 6000ms execution timeout, lease-expiration crash recovery retry, live public `https://example.com` audit + TLS expiry inspection, competitor noise filtering + pricing matrix + screenshot delta, outage monitoring alert, report comparison + PDF/CSV exports, zero browser console/hydration errors, and zero overflow across `390x844`, `1280x800`, `1440x900`, and `2560x1440` viewports.

---

## Known Limitations & Required External Setup

- **Live Cloud Deployment Pending Operator Credentials**: Vercel (`VERCEL_TOKEN`), Supabase project keys (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), Google Cloud OAuth Client ID/Secret, and container worker hosting (Render / Fly.io) are not present in this local environment, so live production URLs, managed Postgres/RLS execution against a remote project, live Google OAuth sign-in, and Upstash/Gemini/Resend delivery could not be verified live against external cloud accounts.
- **Live Browser View**: Live execution uses SSE-delivered Playwright viewport screenshots (`250ms` incremental poll stream) rather than WebRTC video streaming, and is labeled as screenshot-based execution monitoring in the UI.
- **Test-Only Loopback Opt-In**: Local fixture verification enables `SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS=127.0.0.1` strictly inside test runner scripts; this variable must remain unset in production.

---

## Development Roadmap

- **Phase 1 — Foundation**: Repository setup, 20-table schema + RLS, dual SQLite/Supabase adapter, auth, design system, landing page, workspace shell.
- **Phase 2 — Functional Testing Engine**: Playwright worker, SSRF & redirect protection, page crawl, broken links/images, JS/network errors, responsive & WCAG checks, screenshot storage.
- **Phase 3 — Competitor Intelligence**: `robots.txt` verification, page extraction, noise normalization, categorized diffing, pricing matrix, screenshot delta & synchronized overlay comparison, evidence-backed AI summaries.
- **Phase 4 — Monitoring & Reporting**: Scheduled uptime/HTTP/TLS/content/performance/regression checks, notification center, interactive charts, period comparison, PDF & CSV exports.
- **Phase 5 — Advanced Capabilities**: Natural-language test compiler, custom multi-step test suites, SSE live execution controls (Pause/Resume/Stop), run-to-run regression diffs.
- **Phase 6 — Production Hardening**: Hardened secret enforcement, 3-tier distributed rate limiting, Migration `0002`, concurrent worker leases/crash recovery/timeouts, Google OAuth PKCE `/auth/callback`, Server Component SSR hydration, 10 unit + 15 E2E checks, multi-viewport audit, CI workflow, and deployment manifests.
