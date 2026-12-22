import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/crypto";
import { compileNaturalLanguageTest } from "@/lib/browser/nl-compiler";
import { compareSnapshots } from "@/lib/competitors/diff";
import { normalizePageText } from "@/lib/competitors/normalizer";
import { SqliteSiteIQDatabase } from "@/lib/db/sqlite-adapter";
import type { ReportRecord, WebsiteSnapshotRecord } from "@/lib/db/types";
import { generateReportPdfBuffer } from "@/lib/reports/pdf-generator";

describe("Core Engine, Rate Limiter, Crash Recovery & Tenant Isolation", () => {
  it("compiles natural-language pricing/signup/validation instructions", () => {
    const res = compileNaturalLanguageTest(
      "Open my website, navigate to the pricing page, verify that the signup button works, and check whether the registration form validates invalid email addresses.",
      "https://example.com"
    );
    expect(res.blockedReason).toBeUndefined();
    const types = res.steps.map((s) => s.type);
    expect(types).toContain("goto");
    expect(types).toContain("navigate_link");
    expect(types).toContain("click");
    expect(types).toContain("check_email_validation");
  });

  it("filters dynamic noise and detects meaningful competitor changes", () => {
    const textV1 = "SiteIQ Pro Plan $79/mo\nUpdated 5 seconds ago\n2026-12-21T20:00:00Z\nSponsored banner";
    const textV1b = "SiteIQ Pro Plan $79/mo\nUpdated 2 minutes ago\n2026-12-21T20:05:00Z\nAdvertisement: Deal";

    const n1 = normalizePageText(textV1);
    const n1b = normalizePageText(textV1b);
    expect(n1.normalizedHash).toBe(n1b.normalizedHash);
    expect(n1b.noiseLinesFiltered).toBeGreaterThanOrEqual(3);

    const makeSnap = (
      id: string,
      price: string,
      nav: Array<{ text: string; href: string }>,
      normText: string,
      hash: string
    ): WebsiteSnapshotRecord => ({
      id,
      workspace_id: "ws1",
      competitor_id: "comp1",
      url: "https://comp.example",
      status: "completed",
      robots_allowed: true,
      title: id === "s2" ? "New Title" : "Old Title",
      meta_description: "",
      normalized_text_hash: hash,
      raw_text: normText,
      normalized_text: normText,
      sections_json: [{ heading: "Overview", text: "Overview" }],
      pricing_json: [{ plan: "Pro", price, context: "" }],
      nav_links_json: nav,
      announcements_json: [],
      tech_stack_json: ["Next.js"],
      screenshot_id: null,
      captured_at: new Date().toISOString(),
    });

    const snap1 = makeSnap(
      "s1",
      "$79/mo",
      [{ text: "Pricing", href: "/pricing" }],
      n1.normalizedText,
      n1.normalizedHash
    );
    const snap1b = makeSnap(
      "s1",
      "$79/mo",
      [{ text: "Pricing", href: "/pricing" }],
      n1b.normalizedText,
      n1b.normalizedHash
    );
    expect(compareSnapshots(snap1, snap1b).hasMeaningfulChanges).toBe(false);

    const n2 = normalizePageText("SiteIQ Pro Plan $99/mo\nEnterprise AI Copilot");
    const snap2 = makeSnap(
      "s2",
      "$99/mo",
      [
        { text: "Pricing", href: "/pricing" },
        { text: "Changelog", href: "/changelog" },
      ],
      n2.normalizedText,
      n2.normalizedHash
    );
    const diff = compareSnapshots(snap1, snap2);
    expect(diff.hasMeaningfulChanges).toBe(true);
    expect(diff.changes.map((c) => c.category)).toContain("pricing");
    expect(diff.changes.map((c) => c.category)).toContain("navigation");
    expect(diff.pricingComparison.find((p) => p.plan === "pro")?.status).toBe("updated");
  });

  it("enforces scrypt hashing, tenant isolation, batch queries, atomic rate limits, and crash recovery", async () => {
    const hash = await hashPassword("StrongPassword123!");
    expect(await verifyPassword("StrongPassword123!", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);

    const tmpDb = path.join(os.tmpdir(), `siteiq-test-${Date.now()}.db`);
    const db = new SqliteSiteIQDatabase(tmpDb);

    try {
      const userA = await db.createUser({ email: "a@test.local", name: "User A", password_hash: hash });
      const userB = await db.createUser({ email: "b@test.local", name: "User B", password_hash: hash });
      const wsA = await db.createWorkspace({ name: "WS A", slug: "ws-a-" + Date.now(), owner_id: userA.id });
      const wsB = await db.createWorkspace({ name: "WS B", slug: "ws-b-" + Date.now(), owner_id: userB.id });

      const projA = await db.createProject({ workspace_id: wsA.id, name: "Secret Project A" });
      expect(await db.getProject(wsA.id, projA.id)).not.toBeNull();
      expect(await db.getProject(wsB.id, projA.id)).toBeNull();
      expect(await db.getWorkspaceMembership(wsA.id, userB.id)).toBeNull();

      const site = await db.createWebsite({
        workspace_id: wsA.id,
        project_id: projA.id,
        name: "Site",
        url: "https://example.com",
        is_authorized: true,
        ownership_confirmed: true,
      });

      const suite1 = await db.createTestSuite({
        workspace_id: wsA.id,
        project_id: projA.id,
        website_id: site.id,
        name: "Suite 1",
        mode: "custom",
      });
      await db.createTestCase({
        workspace_id: wsA.id,
        suite_id: suite1.id,
        name: "Case 1",
        instruction: "Open homepage",
      });
      const batchCases = await db.listTestCasesForSuites(wsA.id, [suite1.id]);
      expect(batchCases.get(suite1.id)?.length).toBe(1);

      // Atomic DB-backed rate limit
      const rl1 = await db.checkDbRateLimit("unit:key", 2, 60_000);
      const rl2 = await db.checkDbRateLimit("unit:key", 2, 60_000);
      const rl3 = await db.checkDbRateLimit("unit:key", 2, 60_000);
      expect(rl1.allowed).toBe(true);
      expect(rl2.allowed).toBe(true);
      expect(rl3.allowed).toBe(false);
      expect(rl3.retryAfterSeconds).toBeGreaterThanOrEqual(1);

      // Worker crash recovery & retry limit
      const run = await db.createTestRun({
        workspace_id: wsA.id,
        project_id: projA.id,
        website_id: site.id,
        mode: "auto",
        target_url: site.url,
        max_retries: 1,
      });
      await db.claimNextQueuedTestRun("worker-crashed", 60);
      await db.updateTestRun(run.id, {
        lease_expires_at: new Date(Date.now() - 60_000).toISOString(),
      });
      const rec1 = await db.recoverStaleRuns();
      expect(rec1.requeued).toBe(1);
      expect((await db.getTestRun(wsA.id, run.id))?.status).toBe("queued");

      // Exhaust retry budget -> second crash transitions to failed
      await db.claimNextQueuedTestRun("worker-crashed-2", 60);
      await db.updateTestRun(run.id, {
        lease_expires_at: new Date(Date.now() - 60_000).toISOString(),
      });
      const rec2 = await db.recoverStaleRuns();
      expect(rec2.failed).toBe(1);
      expect((await db.getTestRun(wsA.id, run.id))?.status).toBe("failed");
    } finally {
      db.close();
      fs.rmSync(tmpDb, { force: true });
      fs.rmSync(`${tmpDb}-wal`, { force: true });
      fs.rmSync(`${tmpDb}-shm`, { force: true });
    }
  });

  it("generates a valid PDF report buffer", async () => {
    const fakeReport: ReportRecord = {
      id: "rep-1",
      workspace_id: "ws-1",
      project_id: null,
      title: "Q4 Verification Report",
      report_type: "executive",
      period_start: new Date().toISOString(),
      period_end: new Date().toISOString(),
      ai_executive_summary: "Report covers 2 runs with avg score 88/100.",
      created_by: "user-1",
      created_at: new Date().toISOString(),
      payload_json: {
        generatedAt: new Date().toISOString(),
        aiProvider: "deterministic",
        overview: {
          totalRuns: 2,
          completedRuns: 2,
          failedRuns: 0,
          passRatePct: 100,
          avgHealthScore: 88,
          totalFindings: 1,
          criticalFindings: 0,
          highFindings: 1,
          mediumFindings: 0,
          lowFindings: 0,
          monitoringChecks: 3,
          uptimePct: 100,
          competitorChangesCount: 1,
        },
        performanceSummary: { avgTtfbMs: 42, avgDomContentLoadedMs: 120, avgLoadEventMs: 210 },
        topFindings: [
          {
            id: "f1",
            severity: "high",
            category: "broken_link",
            title: "Broken link /old",
            pageUrl: "https://example.com",
            aiFix: "Update link",
          },
        ],
        accessibilityFindings: [],
        runHistory: [],
        competitorChanges: [],
        screenshots: [],
        recommendedActions: ["Fix broken link /old"],
      },
    };
    const buf = await generateReportPdfBuffer(fakeReport);
    expect(buf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buf.byteLength).toBeGreaterThan(800);
  });
});
