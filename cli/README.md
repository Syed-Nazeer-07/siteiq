# siteiq

```
npx playwright install chromium   # once
siteiq http://localhost:3000
siteiq https://example.com        # read only; add --own if you may test it
```

Writes `siteiq-report/report.html`, and `siteiq.spec.ts` when a problem can be replayed.

Build and pack it from the repository root with `npm run build:cli`, which writes
`cli/siteiq-cli-<version>.tgz`. It is not published to npm. The npm name `siteiq`
belongs to someone else, so never run `npx siteiq` expecting this tool.
