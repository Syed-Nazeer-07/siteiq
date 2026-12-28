# Performance notes

Measured on a Windows ARM64 laptop against local production builds. These are not live-site measurements.

## Moving between signed-in pages

Measured with `scripts/perf-nav.ts`: a local production build, 12 finished tests across 4 websites, 80 ms added between
browser and server and 25 ms to every database call (median of 5). The delays stand in for distance; they are not live
measurements.

| Click | Before | After, pointer rested 200 ms first | After, no hover (touch) |
| --- | --- | --- | --- |
| Home to Websites | 319 ms | 174 ms | about 320 ms |
| Websites to Tests | 316 ms | 125 ms | 293 ms |
| Tests to Monitoring | 318 ms | 90 ms | 307 ms |
| Monitoring to Competitors | 316 ms | 139 ms | 310 ms |
| Competitors to Reports | 319 ms | 109 ms | 246 ms |
| Back to a page seen in the last 30 s | 313 ms | 9 to 11 ms | 11 to 12 ms |
| Reports to Settings | 314 ms | 106 ms | 267 ms |

Full page loads are unchanged (395 to 425 ms before, 400 to 444 ms after). A first visit in a fresh browser also
downloads that page's script, about 100 ms here; browsers then keep it until the next deployment.

Causes, and what changed:

- Every click took about 315 ms whatever the page needed, because `app/loading.tsx` showed a skeleton and React then
  holds the real page back for 300 ms. The skeleton is now a Suspense boundary in the layout, so it appears on a first
  load only. On a click the chosen tab lights up and the old page fades until the new one is there.
- Pages are fetched when a link is pointed at, and kept for 30 s. Every change made in the browser drops them
  (`lib/api-write.ts`, and the run dock when a test moves on). A change made elsewhere, such as on another device or
  by a scheduled check, can take up to 30 s to appear.
- Settings pages load their data with the HTML instead of fetching it after the page is shown.
- The Websites page no longer runs every query of the Home page.
- Every API function carried the 94 MB serverless browser. Only routes that can start one do now; the others are 2 to
  3 MB.

Live, before these changes (Vercel and Supabase logs, 28 minutes of real use): pages rendered in 70 to 500 ms when warm
(one took 1.2 s), cold pages in about 450 to 500 ms, cold API calls in 1.0 to 1.6 s, and single database calls in 6 to
65 ms. The effect of the smaller functions on cold starts has not been measured; it needs a deployment.

## Database round trips

A fixed 100 ms delay was added to every database call to stand in for network distance, then the old and new code
were measured the same way (median of 5).

| Action | Before | After |
| --- | --- | --- |
| Start a test (API reply) | 1216 ms | 699 ms |
| Add a website (API reply) | 795 ms | 453 ms |
| Run detail (API reply) | 668 ms | 452 ms |
| Run page, full load | 567 ms | 347 ms |
| Runs page, full load | 472 ms | 343 ms |
| Overview, full load | 481 ms | 350 ms |
| Click Websites: first visible response | 469 ms | 7 ms |
| Click Websites: content shown | 469 ms | 354 ms |
| Click Testing: form ready to use | 721 ms | 460 ms |

What changed: the user and their workspaces load together, the workspace role comes from that list instead of a second
query, independent queries run side by side, the New test page receives its data with the HTML, and `app/loading.tsx`
gives every navigation an immediate, prefetched response.

`/app/testing` as a full page load is slower than before (360 to 449 ms) because it now includes the data that used to
be fetched afterwards. The form is ready sooner.

## Hosting region

Functions ran in `iad1` (US East) while the database is in `ap-south-1` (Mumbai). `vercel.json` now pins `bom1`.
This takes effect on the next deployment and has not been measured live yet. Before the change, `/api/health` took
1.1 to 3.8 s from India.

## Browser runs (`scripts/perf-baseline.ts`, local SQLite, no added delay)

Start test replies in 19 to 34 ms, queue wait is under 10 ms, and a full audit of the fixture site takes about 4.6 to
4.8 s, of which about 4.1 s is inside recorded steps. Click to first recorded step was 1.2 to 1.3 s in three runs. An
earlier single run measured 2.8 s; nothing changed here explains that, so treat it as first-run variance.

Page weight did not improve: JavaScript is about the same (475 to 520 KB decoded), and the new landing page transfers
about 60 KB more in total because of its fonts and screenshots.

## Cost of the richer live view

The automatic audit now scrolls tall pages before judging images, follows one on-screen link by clicking it, and keeps
the frame from before the click. On the fixture site a full run takes about 5.0 s, up from about 4.7 s (three runs each
way, one extra step and frame). Click to first recorded step is about 1.3 s, unchanged.
