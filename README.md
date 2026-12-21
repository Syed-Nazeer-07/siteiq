# SiteIQ — AI Website Intelligence & Automated Testing Platform

**Know what breaks. Know what changes. Stay ahead.**

SiteIQ is an enterprise SaaS platform that unifies real Playwright browser-based automated testing, competitor intelligence with noise-filtered visual comparison, scheduled website monitoring, and evidence-backed reporting inside a tenant-isolated workspace architecture.

---

## Product Overview

SiteIQ is built around real execution rather than simulated metrics or placeholder dashboards:

- **Automated Website Testing**: Crawls authorized websites in isolated Playwright browser contexts to detect broken links, non-navigable buttons, broken images, JavaScript console/page exceptions, failed network requests, multi-hop redirect chains, mobile/tablet/desktop layout overflow, WCAG accessibility issues, performance timings, and form/login validation behavior.
- **Natural-Language & Custom Test Suites**: Compiles plain-English instructions (for example: *"Open my website, navigate to the pricing page, verify that the signup button works, and check whether the registration form validates invalid email addresses"*) into guarded, deterministic Playwright execution steps.
- **Live Browser Execution Monitoring**: Streams real viewport PNG screenshots, element bounding-box cursor coordinates, current action status, execution timelines, failure screenshots, and Pause / Resume / Stop controls over Server-Sent Events (SSE). Explicitly labeled as screenshot-based execution monitoring when video streaming is absent.
- **Competitor Intelligence**: Captures public competitor snapshots while respecting `robots.txt`, strips ephemeral noise (timestamps, relative time strings, tracking IDs, rotating ad labels), classifies meaningful updates (pricing, features, navigation, announcements, positioning, redesigns, tech stack), and provides visual before/after screenshot and normalized text comparisons.
- **Persistent Website Monitoring**: Executes scheduled checks for HTTP availability, response latency regressions, TLS/SSL certificate expiration (`node:tls`), normalized content changes, competitor updates, and test suite regressions with retry policies and notifications.
- **Evidence-Backed AI & Reporting**: Analyzes actual collected findings and snapshots (using Gemini, OpenAI-compatible, Ollama, or the built-in deterministic analyzer), produces executive reports citing exact finding/snapshot IDs, and exports real PDF (`pdf-lib`) and CSV files.

---

## Application Screenshots

### Marketing Landing Page (Light & Dark Themes)

![SiteIQ Landing Page Light](docs/screenshots/landing-light.png)

![SiteIQ Landing Page Dark](docs/screenshots/landing-dark.png)

### Workspace Overview & Mobile Responsiveness

![SiteIQ Overview Dashboard](docs/screenshots/dashboard-overview.png)

![SiteIQ Mobile Overview](docs/screenshots/mobile-dashboard.png)

### Live Screenshot Execution & Competitor Intelligence

![SiteIQ Live Execution Monitor](docs/screenshots/live-execution.png)

![SiteIQ Competitor Comparison](docs/screenshots/competitor-diff.png)

### Evidence-Backed Reporting

![SiteIQ Reports View](docs/screenshots/reports-view.png)

---

## Architecture Diagram

```mermaid
flowchart TB
    User["User / Browser (Next.js App Router UI)"] -->|"HTTPS + Signed Session Cookie"| API["Next.js Server & API Routes"]
    API -->|"Auth & RBAC Guard"| Auth["Auth Layer (scrypt + HMAC / Supabase Auth)"]
    API -->|"Tenant-Scoped Queries"| DB["Database Adapter (SQLite WAL / Supabase Postgres RLS)"]
    API -->|"SSE Stream (/api/runs/[id]/stream)"| User

    Worker["Standalone Worker (worker/index.ts)"] -->|"Claims Queued Jobs & Due Monitors"| DB
    Worker -->|"Provider Interface"| Browser["Playwright Browser Provider (Isolated Contexts)"]
    Browser -->|"SSRF Route Interceptor + Action Guard"| Target["Authorized Websites & Public Competitors"]
    Browser -->|"PNG Screenshots"| Storage["Artifact Storage (Local FS / Supabase Storage)"]
    Worker -->|"Untrusted Content Sanitizer"| AI["AI Provider (Gemini / OpenAI / Ollama / Deterministic)"]
    Worker -->|"HTTP / TLS Checks"| Alerts["Notifier (In-App + Optional SMTP / Resend)"]
```

---

## Technology Stack

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, Lucide Icons, Geist & Geist Mono fonts
- **Backend & Persistence**: Next.js Route Handlers (REST + SSE), Zod validation, SQLite (`node:sqlite` in WAL mode) for zero-config local execution, Supabase PostgreSQL + Row-Level Security + Supabase Storage for cloud persistence
- **Browser Automation**: Playwright (`BrowserExecutionProvider` abstraction, Playwright default, optional TinyFish adapter)
- **AI Intelligence**: Provider-independent adapter supporting Gemini REST, OpenAI-compatible APIs, local Ollama, and a zero-dependency Deterministic Evidence Analyzer
- **Reporting & Diffing**: `pdf-lib` PDF generation, RFC 4180 formula-safe CSV export, `diff` line comparison
- **Testing & CI**: Vitest unit/security suite, controlled local HTTP fixture server, Playwright end-to-end verification, GitHub Actions CI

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

Copy `.env.example` to `.env.local` and adjust secrets for production or custom providers:

```bash
cp .env.example .env.local
```

SiteIQ starts in **local-first mode** automatically when Supabase keys are omitted, persisting data in `data/siteiq.db` and screenshots in `data/storage/`.

### 3. Build or Start Development Server & Worker

Run the web application and the standalone browser worker in separate terminals:

Terminal 1 (Web Application):
```bash
npm run dev
```

Terminal 2 (Background Playwright Worker):
```bash
npm run worker
```

Open `http://localhost:3000`, create an account at `/auth`, complete the guided onboarding wizard, and launch a live test run.

---

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | No | `http://localhost:3000` | Public application base URL |
| `SESSION_SECRET` | Prod | Dev fallback | HMAC secret for signing session tokens |
| `CREDENTIALS_ENCRYPTION_KEY` | Prod | Derived fallback | Secret used to derive the AES-256-GCM key for website test credentials |
| `SITEIQ_DB_PATH` | No | `./data/siteiq.db` | SQLite database file path (local mode) |
| `SITEIQ_STORAGE_DIR` | No | `./data/storage` | Local directory for screenshot artifacts |
| `NEXT_PUBLIC_SUPABASE_URL` | Cloud | — | Supabase project URL (enables Supabase mode) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cloud | — | Supabase anonymous public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Cloud | — | Supabase service role key for worker & server mutations |
| `SUPABASE_STORAGE_BUCKET` | Cloud | `siteiq-artifacts` | Supabase Storage bucket name |
| `SITEIQ_BROWSER_PROVIDER` | No | `playwright` | `playwright` or `tinyfish` |
| `PLAYWRIGHT_EXECUTABLE_PATH` | No | Auto-detected | Optional override path to Chromium/Edge binary |
| `TINYFISH_API_KEY` | Optional | — | API key for TinyFish browser provider |
| `SITEIQ_AI_PROVIDER` | No | `auto` | `auto`, `gemini`, `openai`, `ollama`, or `deterministic` |
| `GEMINI_API_KEY` | Optional | — | Google Gemini API key |
| `AI_API_KEY` / `AI_BASE_URL` | Optional | — | OpenAI-compatible LLM credentials |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | Optional | `http://127.0.0.1:11434` | Local Ollama endpoint and model |
| `RESEND_API_KEY` / `EMAIL_FROM` | Optional | — | Resend transactional email configuration |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Optional | — | Standard SMTP email alerting |
| `SITEIQ_WORKER_POLL_MS` | No | `1500` | Worker queue polling interval in milliseconds |
| `SITEIQ_RUN_TIMEOUT_MS` | No | `120000` | Hard per-run execution timeout in milliseconds |
| `SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS` | Test Only | Empty | Comma-separated hostnames allowed past SSRF checks during local fixture testing only |

---

## Database Setup

### Local Mode (Automatic)

No manual migration required. `SqliteSiteIQDatabase` initializes all normalized tables, indexes, WAL journaling, and foreign keys automatically on startup.

### Supabase PostgreSQL Mode

1. Create a Supabase project and configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
2. Apply `supabase/migrations/0001_initial_schema.sql` via the Supabase SQL Editor or CLI (`supabase db push`). This provisions all 20 normalized domain tables, indexes, tenant-isolation Row-Level Security (RLS) policies, and the `cleanup_expired_siteiq_artifacts()` retention function.
3. Create a private Storage bucket named `siteiq-artifacts` (matching `SUPABASE_STORAGE_BUCKET`).
4. Enable Google OAuth under Authentication -> Providers in the Supabase Dashboard if using Google sign-in.

---

## Browser Worker Setup & TinyFish Evaluation

Long-running Playwright sessions are executed inside `worker/index.ts` rather than serverless API routes so execution never hits serverless duration or memory limits.

### Running the Worker

```bash
npm run worker
```

For containerized deployment (Railway, Fly.io, Render, or a VPS), use `Dockerfile.worker`:

```bash
docker build -f Dockerfile.worker -t siteiq-worker .
docker run --env-file .env siteiq-worker
```

### TinyFish Evaluation

SiteIQ implements a provider-independent `BrowserExecutionProvider` interface (`src/lib/browser/provider.ts`) with an optional `TinyFishBrowserProvider` stub (`src/lib/browser/tinyfish-provider.ts`).

- **Capability Assessment**: TinyFish offers cloud-hosted agentic browser execution without managing Chromium locally, which helps in serverless-only deployments.
- **Usage & Free-Tier Fit**: TinyFish is usage-metered without an unlimited free tier suitable for continuous scheduled QA/monitoring, and provides less direct CDP-level interception for deterministic JS console/network error capture, exact bounding-box cursor tracking, and computed CSS WCAG contrast calculations than Playwright.
- **Decision**: Playwright is the default primary engine (`SITEIQ_BROWSER_PROVIDER=playwright`), while TinyFish remains pluggable behind the shared interface without vendor lock-in.

---

## Deployment Instructions

1. **Database & Storage**: Provision Supabase PostgreSQL and apply `supabase/migrations/0001_initial_schema.sql`.
2. **Frontend & API (`vercel.json`)**: Deploy the Next.js application to Vercel (`vercel deploy`), setting Supabase, `SESSION_SECRET`, `CREDENTIALS_ENCRYPTION_KEY`, and optional AI/email keys in Vercel Environment Variables.
3. **Browser Worker**: Deploy `Dockerfile.worker` to a persistent container host (Fly.io, Railway, Render, or EC2) pointing at the same Supabase project so queued runs, competitor snapshots, and scheduled monitors execute continuously.

---

## Security Considerations

- **Server-Side Authorization & Tenant Isolation**: Every workspace-scoped route validates session authentication and verifies membership in `workspace_members` (with role hierarchy `viewer < member < admin < owner`). Cross-workspace requests return HTTP `403`.
- **SSRF & Redirect Protection**: `src/lib/security/url-validator.ts` restricts schemes to `http`/`https`, rejects embedded URL credentials, blocks loopback, private, link-local, and cloud metadata IPv4/IPv6 ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`), and resolves DNS before connecting. Playwright contexts additionally enforce `context.route("**/*", ...)` validation on every sub-request and HTTP redirect.
- **Responsible Automation & Destructive Action Guards**: `src/lib/security/action-guard.ts` rejects instructions and targets related to financial purchases, checkout submissions, account deletions, and outbound messaging. CAPTCHA / anti-bot challenges (reCAPTCHA, hCaptcha, Cloudflare Turnstile) trigger immediate `blocked_by_captcha` halts without bypass attempts. Competitor monitoring checks `robots.txt` prior to crawling.
- **Credential & Prompt Injection Defense**: Website test credentials are encrypted at rest with AES-256-GCM and redacted from logs, findings, and execution steps. Untrusted webpage text is sanitized (`src/lib/security/prompt-defense.ts`), stripped of injection tags, and wrapped in nonce-delimited XML boundaries before AI inspection. CSV exports neutralize spreadsheet formulas (`=`, `+`, `-`, `@`).

---

## Verification

Run unit/security checks:
```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Run the full end-to-end Playwright verification suite (spins up the controlled defective/competitor HTTP fixture server, production Next.js server, and standalone Playwright worker):
```bash
npx tsx tests/e2e/verify-all.ts
```

---

## Known Limitations

- **Cloud Credentials**: Live Vercel deployment, Supabase Auth Google OAuth, and external SMTP/Resend email delivery require external service credentials to be supplied by the operator. Without email credentials, alerts persist reliably in-app and record `email_sent = false`.
- **Single-Node Rate Limiter**: API rate limiting uses in-memory sliding windows per process; multi-replica production deployments should back rate limits with Redis or Upstash.
- **Live Browser View**: Live execution uses SSE-delivered Playwright viewport screenshots rather than WebRTC video streaming, and is labeled accordingly in the interface.
- **Test-Only Loopback Opt-In**: Local fixture verification enables `SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS=127.0.0.1` strictly for test processes; this variable must remain unset in production.

---

## Development Roadmap

- **Phase 1 — Foundation**: Repository setup, 20-table schema + RLS, dual SQLite/Supabase adapter, auth, design system, landing page, workspace shell.
- **Phase 2 — Functional Testing Engine**: Playwright worker, SSRF & redirect protection, page crawl, broken links/images, JS/network errors, responsive & WCAG checks, screenshot storage.
- **Phase 3 — Competitor Intelligence**: `robots.txt` verification, page extraction, noise normalization, categorized diffing, before/after visual comparison, evidence-backed AI summaries.
- **Phase 4 — Monitoring & Reporting**: Scheduled uptime/HTTP/TLS/content/performance/regression checks, notification center, PDF & CSV exports.
- **Phase 5 — Advanced Capabilities**: Natural-language test compiler, custom multi-step test suites, SSE live execution controls (Pause/Resume/Stop), run-to-run regression diffs.
- **Phase 6 — Production Hardening**: Security unit tests, controlled fixture end-to-end suite, mobile responsiveness audit, CI workflow, deployment configs, documentation.
