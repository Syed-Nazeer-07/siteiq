# SiteIQ — AI Website Intelligence & Automated Testing Platform

**Know what breaks. Know what changes. Stay ahead.**

SiteIQ is a production-hardened SaaS platform that unifies Playwright browser-based automated testing, competitor intelligence with noise-filtered visual comparison, scheduled website monitoring, and evidence-backed reporting inside a tenant-isolated workspace architecture.

---

## Product Overview

SiteIQ is built around real execution rather than simulated metrics or placeholder dashboards:

- **Automated Website Testing**: Crawls authorized websites in isolated Playwright browser contexts to detect broken links, non-navigable buttons, broken images, JavaScript console/page exceptions, failed network requests, multi-hop redirect chains, mobile/tablet/desktop layout overflow, WCAG accessibility issues, performance timings, and form/login validation behavior.
- **Natural-Language & Custom Test Suites**: Compiles plain-English instructions (for example: *"Open my website, navigate to the pricing page, verify that the signup button works, and check whether the registration form validates invalid email addresses"*) into guarded, deterministic Playwright execution steps.
- **Live run view**: a large browser stage showing a screenshot for each step (not video), with the page address and title, a pointer, click marker and element outline where the test actually clicked or typed, a step timeline, findings as they are found, and Pause / Resume / Stop. Updates arrive over Server-Sent Events. A panel follows active runs while you use the rest of the app; closing it does not stop the test. Stored test credentials are blacked out of screenshots.
- **Competitor Intelligence**: Captures public competitor snapshots while respecting `robots.txt`, strips ephemeral noise (timestamps, relative time strings, tracking IDs, rotating ad labels), classifies meaningful updates (pricing, features, navigation, announcements, positioning, redesigns, tech stack), renders a structured **Pricing Tier Matrix**, computes **screenshot visual delta percentages**, and provides both a **synchronized Before / After Overlay Slider** and **Side-by-Side** comparison view.
- **Persistent Website Monitoring & Visualization**: Executes scheduled checks for HTTP availability, response latency regressions (`LatencyBarChart`), TLS/SSL certificate expiration (`node:tls`), normalized content changes, competitor updates, and test suite regressions with retry policies and notifications.
- **Interactive Analytics & Evidence-Backed Reporting**: Hydrates workspace routes directly via Next.js Server Components with deterministic UTC formatting (`src/lib/format-date.ts`), interactive **TrendLineChart** / **LatencyBarChart** visualizations, multi-period **Report Period Comparison** delta tables, and real PDF (`pdf-lib`) + formula-safe CSV exports referencing exact finding/snapshot IDs.
- **Enterprise Auth & Distributed Controls**: Supports dual-mode local scrypt/HMAC or Supabase Auth with Google OAuth PKCE (`/auth/callback`), mandatory production secret validation (`src/lib/security/env.ts`), 3-tier distributed rate limiting (`src/lib/security/rate-limit.ts`), and concurrent lease-managed browser workers (`worker/index.ts`).

---

## Application Screenshots

### Marketing Landing Page (Light & Dark Themes)

![SiteIQ Landing Page Light](docs/screenshots/landing-light.png)

![SiteIQ Landing Page Dark](docs/screenshots/landing-dark.png)

### Home: paste an address, run a test

![SiteIQ home screen](docs/screenshots/dashboard-overview.png)

![SiteIQ home screen at 2560px](docs/screenshots/overview-2k.png)

![SiteIQ home screen on a phone](docs/screenshots/mobile-dashboard.png)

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
    API -->|"SSE, checked every 500ms (/api/runs/[id]/stream)"| User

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

- **Frontend**: Next.js 16 (App Router + Server Component initial hydration), React 19, TypeScript (strict), Tailwind CSS v4, Lucide Icons, Archivo & JetBrains Mono fonts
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

Open `http://localhost:3000`, create an account at `/auth`, then paste a website address on the home screen to run a live test. The website is named from its page.

---

## How Tests Run

Tests, competitor snapshots and "run now" monitor checks execute inside the web app, so no separate
worker is needed. The landing page also has an account-free check of a single page (`/api/quick-check`).

- Scheduled monitors run when something else is queued, from the daily Vercel cron at
  `/api/cron/tick` (needs `CRON_SECRET`), or from the GitHub Actions workflow (needs Supabase secrets).
- To use a standalone worker instead, set `SITEIQ_EXECUTION=worker` and run `npm run worker`.
- Every outgoing request, including browser traffic and redirects, is checked when the connection is
  made, and private addresses are refused.

The sections below that describe the worker apply to `SITEIQ_EXECUTION=worker`.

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
| `SITEIQ_RUN_TIMEOUT_MS` | No | `240000` | Hard per-run execution timeout in milliseconds |
| `SITEIQ_MAX_CONCURRENT_JOBS` | No | `2` | Maximum concurrent Playwright runs per worker instance |
| `SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS` | Test Only | Empty | Comma-separated hostnames allowed past SSRF checks during local fixture testing only |

---

## Database Setup

### Local Mode (Automatic)

No manual migration required. `SqliteSiteIQDatabase` initializes all normalized tables, composite indexes, lease/retry columns, `rate_limits`, WAL journaling, and foreign keys automatically on startup.

### Supabase PostgreSQL Mode

1. Create a Supabase project and configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
2. Apply all four SQL migrations in order via the Supabase CLI (`npx supabase db push`) or SQL Editor:
   - `supabase/migrations/0001_initial_schema.sql`: provisions the 20 normalized domain tables, indexes, tenant-isolation Row-Level Security (RLS) policies, and artifact retention helper.
   - `supabase/migrations/0002_rate_limits_and_worker_reliability.sql`: provisions `public.rate_limits`, atomic `public.check_rate_limit` RPC, job lease/retry/timeout columns, `public.claim_next_test_run` / `public.claim_next_snapshot` (`FOR UPDATE SKIP LOCKED`) RPCs, composite indexes, and the private `siteiq-artifacts` bucket RLS policies.
   - `supabase/migrations/0003_harden_internal_table_rls.sql`: enables RLS on `users`, `rate_limits`, and `worker_heartbeats` with self-only user policies so unauthenticated PostgREST keys cannot query internal or user rows.
   - `supabase/migrations/0004_step_frame_details.sql`: stores the page address, title and clicked element for each screenshot. Runs still work without it, but the live view then shows no element outline or per-step address.
3. Verify schema readiness and create the private storage bucket automatically:
   ```bash
   npx tsx scripts/setup-supabase.ts
   ```
4. Turn on the two settings below if you want Google sign-in and password reset.

#### Google sign-in

The button appears only when Supabase reports the provider as enabled (checked every five minutes). No code change is needed.

1. In Google Cloud Console, set up the OAuth consent screen, then create an OAuth client of type **Web application**.
2. Add this authorised redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
3. In Supabase, open **Authentication -> Sign In / Providers -> Google**, enable it and paste the client ID and secret.
4. In **Authentication -> URL Configuration**, set the Site URL to your app's address and add `<app url>/auth/callback` and `<app url>/auth?mode=reset` to Redirect URLs.

Email sign-ups are not verified. When someone first signs in with Google to an address that already has a password, SiteIQ retires that password and ends its other sessions, so a stranger who registered the address first loses access.

#### Password reset email

Supabase's built-in mail service only delivers to members of your Supabase organisation and allows very few messages an hour. Set up custom SMTP under **Authentication -> Emails -> SMTP Settings** before real users need reset links.

#### Sessions

`src/proxy.ts` renews an expired access token before the page or API route runs, so people stay signed in for up to 14 days.

---

## Hybrid Free Browser Worker Setup & Cloud Hosting Evaluation

Long-running Playwright sessions execute inside `worker/index.ts` rather than serverless API routes so execution never hits serverless duration or memory limits.

### Free-Tier Cloud Container Evaluation

Researching 2025–2026 free-tier Docker hosts shows that standard PaaS free tiers cannot run continuous headless Chromium workers reliably:

| Platform | Free Tier Specs & Limits | Viability for Persistent Chromium |
| --- | --- | --- |
| **Render** | 512 MB RAM / 0.1 vCPU; spins down after 15 min idle | Unsuitable (OOM crashes running Playwright + idles out queue polling) |
| **Koyeb** | 512 MB RAM / 0.1 vCPU; sleeps after 1 hr inactivity | Unsuitable (512 MB RAM too constrained + cold-start latency) |
| **Fly.io** | Metered credit ($1 without card / $5/mo with card); per-second billing | Partial only (continuous 1 GB RAM machine exceeds $5/mo credit) |
| **Hugging Face Spaces** | 16 GB / 2 vCPU; Docker Spaces now gated behind PRO ($9/mo) & sleep when idle | Unsuitable for always-on backend queue workers |

### Sustainable Zero-Cost Hybrid Architecture

Because headless Chromium runs safely with >= 2 GB RAM, SiteIQ ships two $0 execution paths that both talk directly to the cloud Supabase database and private Storage bucket:

1. **Cloud-Connected Local Worker (`npm run worker`)**: Automatically loads `.env.local` on startup and claims queued test runs and competitor snapshots from remote Supabase PostgreSQL (`FOR UPDATE SKIP LOCKED`), streaming screenshots back into private Supabase Storage (`siteiq-artifacts`) for instant live browser execution from anywhere without paid cloud VMs.
2. **Scheduled GitHub Actions Drain (`.github/workflows/worker-drain.yml`)**: Runs every 30 minutes (`workflow_dispatch` + `cron: "*/30 * * * *"`) on GitHub's free `ubuntu-latest` (7 GB RAM) runner executing `npx tsx worker/index.ts --once` (exits cleanly once the queue is empty). Configure your Supabase keys in GitHub Actions Secrets to activate unattended background draining.

### Running & Reliability Features

```bash
npm run worker          # Persistent cloud/local worker loop
npx tsx worker/index.ts --once   # Single drain pass (used by GitHub Actions)
```

- **Bounded Concurrency**: Executes up to `SITEIQ_MAX_CONCURRENT_JOBS` jobs concurrently inside isolated browser contexts.
- **Lease Renewal & Crash Recovery**: Renews job leases every 15s while running/paused (`renewRunLease`) and sweeps expired worker leases (`recoverStaleRuns`) to automatically re-queue interrupted runs up to `max_retries` or mark them failed when retries are exhausted.
- **Hard Execution Timeouts**: Enforces per-run `timeout_ms` (default `SITEIQ_RUN_TIMEOUT_MS`) using `AbortController` so hanging pages cannot stall the worker queue or falsely complete after abort.

### Optional Container Manifests

If using a low-cost dedicated VPS or container host, deploy `Dockerfile.worker` (`render.yaml` / `fly.toml` included):

```bash
docker build -f Dockerfile.worker -t siteiq-worker .
docker run --env-file .env siteiq-worker
```

### TinyFish Evaluation

SiteIQ implements a provider-independent `BrowserExecutionProvider` interface (`src/lib/browser/provider.ts`) with an optional `TinyFishBrowserProvider` adapter (`src/lib/browser/tinyfish-provider.ts`).

- **Decision**: Playwright remains the default engine (`SITEIQ_BROWSER_PROVIDER=playwright`) because it runs zero-cost in local or GitHub Actions containers and provides direct CDP console/network interception, bounding-box cursor tracking, and computed CSS WCAG contrast evaluation. TinyFish remains pluggable behind the provider interface.

---

## Deployment Instructions

1. **Database & Storage (Live Provisioned)**: Provision Supabase PostgreSQL (`yueizoxkeifaibewtrjq` in `ap-south-1`), apply `0001` to `0004`, and verify with `npx tsx scripts/setup-supabase.ts`.
2. **Frontend & API (`vercel.json`)**: Link `Syed-Nazeer-07/siteiq` on Vercel (`vercel login` -> `vercel --prod`), configuring `NEXT_PUBLIC_APP_URL`, 32+ character `SESSION_SECRET` and `CREDENTIALS_ENCRYPTION_KEY`, Supabase keys, and optional `UPSTASH_REDIS_REST_*` / AI / email keys in Vercel Environment Variables.
3. **Browser Worker**: Run the cloud-bridge local worker (`npm run worker`) for real-time live runs and add GitHub Actions repository secrets (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, `CREDENTIALS_ENCRYPTION_KEY`) to enable `.github/workflows/worker-drain.yml` for zero-cost background queue draining.

---

## Security Considerations

- **Hardened Secret Management**: `src/lib/security/env.ts` forbids hardcoded fallback secrets and enforces 32+ character `SESSION_SECRET` and `CREDENTIALS_ENCRYPTION_KEY` in `NODE_ENV=production`.
- **Distributed Rate Limiting**: Critical auth, run trigger, snapshot, and monitor routes enforce `checkRateLimit` (Upstash Redis -> atomic DB RPC/table -> memory fallback) and emit HTTP `429` with `Retry-After` headers.
- **Server-Side Authorization, PKCE OAuth & Tenant Isolation**: Every workspace-scoped API route and SSR page validates session authentication and `workspace_members` role hierarchy (`viewer < member < admin < owner`), backed by RLS across all 20 tenant tables plus `users`, `rate_limits`, and `worker_heartbeats`. Google OAuth uses cookie-stored PKCE verifiers (`siteiq_pkce`) exchanged in `/auth/callback`, alongside HttpOnly `siteiq_refresh` renewal.
- **SSRF & Redirect Protection**: `src/lib/security/url-validator.ts` restricts schemes to `http`/`https`, rejects embedded URL credentials, blocks loopback, private, link-local, and cloud metadata IPv4/IPv6 ranges, and resolves DNS prior to connection. Playwright contexts enforce `context.route("**/*", ...)` validation on every sub-request and HTTP redirect.
- **Responsible Automation & Prompt Defense**: `src/lib/security/action-guard.ts` blocks destructive actions (checkouts, deletions, outbound messaging) and halts without bypass on CAPTCHA challenges. Website credentials are encrypted with AES-256-GCM and redacted from logs; untrusted webpage text is sanitized before AI inspection; CSV exports neutralize spreadsheet formula prefixes.

---

## Verification

Run typechecking, linting, unit tests (covering secret handling, sessions, workspace isolation, SSRF and prompt defence, rate limits, crash recovery and one real browser run, which is skipped where no browser is installed), and production build:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Run the 15-part local E2E verification suite (isolated from `.env.local` via `SITEIQ_FORCE_LOCAL_DB=1`):

```bash
npx tsx tests/e2e/verify-all.ts
```

Run the 8-part Cloud Supabase + Ollama AI verification suite against live Supabase PostgreSQL, Supabase Auth, Postgres RLS, Private `siteiq-artifacts` Storage, Postgres `check_rate_limit`, concurrent Playwright worker (`--once` drain), and Ollama `qwen2.5:3b`:

```bash
npx tsx tests/e2e/verify-cloud.ts
```

---

## Known Limitations & Required External Setup

- **Sign-in settings live outside the repository**: Google sign-in needs the provider enabled in Supabase, and password reset emails need custom SMTP (see the setup sections above). Until then the Google button is hidden.
- **Email addresses are not verified at sign-up.** Anyone can register an address they do not own; linking Google to such an account resets its password and signs out its other sessions.
- **Not verified here**: the cloud suite (`tests/e2e/verify-cloud.ts`), real Google sign-in, real reset emails and an x64 machine.
- **Transitional Local Worker Model**: Because free cloud PaaS tiers (`512 MB` RAM) cannot sustain headless Chromium reliably, 24/7 sub-minute queue execution uses the cloud-connected local worker (`npm run worker`), complemented by GitHub Actions scheduled queue drains every 30 minutes.
- **Live run view is not video**: it shows one screenshot per step, sent over Server-Sent Events. The pointer marks where the browser clicked or typed; its movement between two positions is drawn by the app.
- **Test-Only Loopback Opt-In**: Local fixture verification enables `SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS=127.0.0.1` strictly inside test runner scripts; this variable must remain unset in production.

---

## Development Roadmap

- **Phase 1 — Foundation**: Repository setup, 20-table schema + RLS, dual SQLite/Supabase adapter, auth, design system, landing page, workspace shell.
- **Phase 2 — Functional Testing Engine**: Playwright worker, SSRF & redirect protection, page crawl, broken links/images, JS/network errors, responsive & WCAG checks, screenshot storage.
- **Phase 3 — Competitor Intelligence**: `robots.txt` verification, page extraction, noise normalization, categorized diffing, pricing matrix, screenshot delta & synchronized overlay comparison, evidence-backed AI summaries.
- **Phase 4 — Monitoring & Reporting**: Scheduled uptime/HTTP/TLS/content/performance/regression checks, notification center, interactive charts, period comparison, PDF & CSV exports.
- **Phase 5 — Advanced Capabilities**: Natural-language test compiler, custom multi-step test suites, SSE live execution controls (Pause/Resume/Stop), run-to-run regression diffs.
- **Phase 6 — Production Hardening & Cloud Integration**: Hardened secret enforcement, 3-tier distributed rate limiting, Migrations `0002`–`0003`, concurrent worker leases/crash recovery/timeouts, hybrid `--once` + GitHub Actions drain worker, Google OAuth PKCE `/auth/callback`, Server Component SSR hydration, 10 unit + 15 local E2E + 8 cloud Supabase & Ollama E2E checks, multi-viewport audit, and CI workflow.
