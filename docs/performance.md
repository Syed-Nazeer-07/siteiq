# Performance notes

Measured on a Windows ARM64 laptop against local production builds. These are not live-site measurements.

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
