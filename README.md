<div align="center">

# SiteIQ

**Test a website in Chromium and see the step where it broke.**

[**Check one page**](https://sitemetric.vercel.app/) · [What it checks](#what-a-browser-test-checks) · [Command line](#command-line) · [Local setup](#local-setup) · [What has been verified](#what-has-been-verified)

</div>

A page can load successfully while its signup button does nothing. SiteIQ clicks through the site in a real browser, records a screenshot at each step and tells you what failed.

## Try it

Use a public website you own or have permission to test. Keep private links, credentials and personal data out of the public checker.

| Goal | Where to start | Result |
| --- | --- | --- |
| Check one page without an account | Enter its URL on the [homepage](https://sitemetric.vercel.app/) and select **Check my site** | A static check that samples up to 12 links. It does not execute JavaScript, so it cannot find dead buttons. |
| Test a site in a browser | Sign in and start a test, or type the steps | **Passed**, **Failed** or **Not fully tested**, with a screenshot for each step. |
| Test without the app | [The `siteiq` command](#command-line) | An HTML report, with no account or database. |
| Watch a site | Create a monitor for availability, speed, changes or certificate expiry | Results over time. See [scheduled checks](#how-tests-run) for how often they really run. |

## What a browser test checks

- **Dead buttons:** buttons that are clicked and change nothing. Pressed only on sites you have marked as yours and authorised, up to 20 per run.
- **Broken links and images**, pages that fail to load, failed requests and script errors.
- **Accessibility:** the axe-core WCAG A and AA rules, on the first page.
- **Layout:** sideways overflow on tablet and phone widths.
- **Behind sign-in:** when a scan finds a sign-in page, its results ask for a demo account and test again signed in. Sign-up forms are never submitted. Use an account made for testing.
- **Your own steps**, such as `click Get started`, `fill email with test@example.com` or `verify "Terms and Conditions" is shown`. Instructions it cannot follow are listed as not tested, never dropped.

A finished run with problems that can be replayed offers **Download Playwright test**. Each test fails while the problem exists and passes once it is fixed. Running it needs `@playwright/test` in your project.

## Command line

The command is not published to npm. The npm package named `siteiq` belongs to someone else, so do not run `npx siteiq`. Build it from this repository:

```bash
npm install
npx playwright install chromium
npm run build:cli
npm install -g ./cli/siteiq-cli-0.1.0.tgz
siteiq http://localhost:3000
```

It writes `siteiq-report/report.html`, plus `siteiq.spec.ts` when a problem can be replayed. On other hosts it only reads the site; add `--own` to press buttons and submit invalid input on a site you may test. `localhost` is treated as yours. Exit codes: `0` passed, `1` problems found, `2` could not test, `3` not fully tested. It needs Node.js 22.13 or later.

## What it does not do

- Signing in works for a one-step form with an email or username and a password. The automatic scan opens only a few pages behind it.
- Typed steps understand a set of phrasings, not any English.
- Buttons with risky or missing names are left unpressed. The risky list is a short set of English phrases, so test a copy of any site that holds real data.
- The check for a rejected email address recognises English messages, the field being marked invalid, or the browser's own block.
- Exported tests open each page directly, so a problem that appears only after a click or sign-in may not be reproduced.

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
- **Scheduled checks** need a trigger when the app is idle. `vercel.json` calls `/api/cron/tick` once a day, which needs `CRON_SECRET`. The GitHub Actions worker runs every 30 minutes only when its Supabase secrets are set. A monitor's shorter interval is not met without a running worker or a more frequent trigger.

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
2. Apply all five SQL migrations in order via the Supabase CLI (`npx supabase db push`) or SQL Editor:
   - `supabase/migrations/0001_initial_schema.sql`: provisions the 20 normalized domain tables, indexes, tenant-isolation Row-Level Security (RLS) policies, and artifact retention helper.
   - `supabase/migrations/0002_rate_limits_and_worker_reliability.sql`: provisions `public.rate_limits`, atomic `public.check_rate_limit` RPC, job lease/retry/timeout columns, `public.claim_next_test_run` / `public.claim_next_snapshot` (`FOR UPDATE SKIP LOCKED`) RPCs, composite indexes, and the private `siteiq-artifacts` bucket RLS policies.
   - `supabase/migrations/0003_harden_internal_table_rls.sql`: enables RLS on `users`, `rate_limits`, and `worker_heartbeats` with self-only user policies so unauthenticated PostgREST keys cannot query internal or user rows.
   - `supabase/migrations/0004_step_frame_details.sql`: stores the page address, title and clicked element for each screenshot. Runs still work without it, but the live view then shows no element outline or per-step address.
   - `supabase/migrations/0005_lock_function_access.sql`: lets only the service role call the functions that run with owner rights, and makes new functions private by default.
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

## What has been verified

Checked in December 2026 on Windows 11 ARM64:

- `npm test`: 162 tests pass and 1 is skipped. They drive real Chromium against pages with deliberately broken and working versions of the same feature. Typecheck, lint and production build pass.
- **Real sites:** SiteIQ itself and the Companio website. These scans found false alarms (a logo's label, a page-handled link, and two large downloads reported as unreachable), which were fixed. On SiteIQ the button check pressed 14 buttons and reported none as dead.

That is two sites, so expect false alarms elsewhere and please report them. Not verified: the command on macOS or Linux, and scheduled checks on the hosted site.

To run the checks:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

The two end-to-end suites below were not part of the figures above.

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
