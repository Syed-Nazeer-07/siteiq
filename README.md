<div align="center">

# SiteIQ

**Test a website in Chromium and see the step where it broke.**

[**Check one page**](https://siteiq-sigma.vercel.app/) · [Local setup](#local-setup) · [How tests run](#how-tests-run) · [Verification](#verification)

</div>

A page can load successfully while its signup button does nothing. SiteIQ uses Playwright to exercise browser flows and capture screenshots, console errors and failed requests so you can investigate the failure.

![SiteIQ showing a browser test and the captured step](docs/screenshots/live-execution.png)

## Try it

Use a public website you own or have permission to test. Keep private links, credentials and personal data out of the public checker.

| Goal | Where to start | Result |
| --- | --- | --- |
| Check one page without an account | Enter its URL on the [homepage](https://siteiq-sigma.vercel.app/) and select **Check my site** | A static page check that samples up to 12 links. It does not execute JavaScript. |
| Reproduce a bug | Sign in and start a browser test or define a series of steps | A screenshot for each step, with the URL and interaction markers. Playback uses still images. |
| Track changes | Save a baseline and compare a later snapshot | Review content and screenshot differences side by side. |
| Monitor a release | Schedule checks for availability, latency or changes | Inspect trends and export findings as PDF or CSV. |

<details>
<summary>View the dashboard, comparisons and reports</summary>

| Test dashboard | Monitoring |
| --- | --- |
| ![SiteIQ dashboard](docs/screenshots/dashboard-overview.png) | ![Website monitoring](docs/screenshots/monitoring-view.png) |
| **Before and after** | **Report history** |
| ![Page comparison](docs/screenshots/competitor-diff.png) | ![Report comparison](docs/screenshots/reports-compare.png) |

</details>

## Local setup

Use Node.js 24 and npm. Local development uses SQLite and stores screenshots in `data/storage/`. You can start without a Supabase project or an AI provider.

```bash
git clone https://github.com/Syed-Nazeer-07/siteiq.git
cd siteiq
npm install
npx playwright install chromium
npm run dev
```

Open [localhost:3000](http://localhost:3000). For full browser tests, create a local account at [/auth](http://localhost:3000/auth). If Chromium is missing, run the install command in the same environment as the process that runs the browser.

## How tests run

The [queue runner](src/lib/jobs/drain.ts) runs inside the web app by default. To move long jobs to a dedicated process, copy [`.env.example`](.env.example) to `.env.local`, set `SITEIQ_EXECUTION=worker`, restart the web app and run `npm run worker` in another terminal. Both processes need the same database, storage and secrets.

- **Inline mode** suits a first run. Long browser sessions can hit a hosting provider’s time or memory limits.
- **Worker mode** needs a running worker to claim queued jobs. If a test stays queued, check the execution mode and worker logs first.
- **Scheduled checks** need a trigger when the app is idle. Configure `CRON_SECRET` for `/api/cron/tick` or configure the scheduled worker in GitHub Actions.

## Architecture

The Next.js app accepts test requests and displays progress. Playwright runs browser steps, while SQLite or PostgreSQL stores jobs and results. A local directory or private Supabase bucket holds screenshots. Optional AI providers can summarise the collected evidence.

<details>
<summary>Configuration, database migrations and deployment</summary>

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
| `SITEIQ_EXECUTION` | No | `inline` | Set to `worker` to process jobs separately |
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

Review the email verification settings for your Supabase project before enabling sign-ups.

#### Password reset email

Supabase's built-in mail service only delivers to members of your Supabase organisation and allows very few messages an hour. Set up custom SMTP under **Authentication -> Emails -> SMTP Settings** before real users need reset links.

#### Sessions

`src/proxy.ts` renews an expired access token before the page or API route runs, so people stay signed in for up to 14 days.

---

## Deployment

Set the production URL, session secret and credential encryption key on the server. Use independent random values of at least 32 characters for the two secrets. Configure durable storage before deploying to an ephemeral filesystem. Keep service-role keys on the server.

For a dedicated worker, see [worker/index.ts](worker/index.ts). Run `npx tsx worker/index.ts --once` for a single drain pass, or `npm run worker` for a continuous process. A scheduled run picks up queued work periodically and can leave jobs waiting between runs.

</details>

## Testing boundaries

Use a staging site with test accounts for state-changing flows. SiteIQ limits outbound destinations and checks redirects. Keep `SITEIQ_ALLOW_LOOPBACK_TEST_HOSTS` unset outside isolated test fixtures. Treat screenshots and exported reports as potentially sensitive.

## Verification

Run typechecking, linting, unit tests (covering secret handling, sessions, workspace isolation, SSRF and prompt defence, rate limits, crash recovery and one real browser run, which is skipped where no browser is installed), and production build:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Run the local E2E verification suite (isolated from `.env.local` via `SITEIQ_FORCE_LOCAL_DB=1`):

```bash
npx tsx tests/e2e/verify-all.ts
```

Run the cloud Supabase + Ollama AI verification suite only against a dedicated test Supabase PostgreSQL, Supabase Auth, Postgres RLS, Private `siteiq-artifacts` Storage, Postgres `check_rate_limit`, concurrent Playwright worker (`--once` drain), and Ollama `qwen2.5:3b`:

```bash
npx tsx tests/e2e/verify-cloud.ts
```

---

[Report a reproducible issue](https://github.com/Syed-Nazeer-07/siteiq/issues/new) with the browser version, execution mode, expected result and failing step. Redact tokens, cookies and account details.
