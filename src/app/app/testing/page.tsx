"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ListChecks, Play, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  Button,
  EmptyState,
  Input,
  Panel,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui/primitives";
import type { TestCaseRecord, TestSuiteRecord, WebsiteRecord } from "@/lib/db/types";

type SuiteWithCases = TestSuiteRecord & { cases: TestCaseRecord[] };

export default function WebsiteTestingPage() {
  const router = useRouter();
  const [websites, setWebsites] = useState<WebsiteRecord[]>([]);
  const [suites, setSuites] = useState<SuiteWithCases[]>([]);
  const [selectedWebsiteId, setSelectedWebsiteId] = useState("");
  const [mode, setMode] = useState<"auto" | "nl" | "custom">("auto");
  const [nlPrompt, setNlPrompt] = useState(
    "Open my website, navigate to the pricing page, verify that the signup button works, and check whether the registration form validates invalid email addresses."
  );

  const [suiteName, setSuiteName] = useState("");
  const [caseName, setCaseName] = useState("");
  const [caseInstruction, setCaseInstruction] = useState("");
  const [pendingCases, setPendingCases] = useState<Array<{ name: string; instruction: string }>>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    const [wRes, sRes] = await Promise.all([fetch("/api/websites"), fetch("/api/suites")]);
    const wJson = (await wRes.json()) as { websites?: WebsiteRecord[] };
    const sJson = (await sRes.json()) as { suites?: SuiteWithCases[] };
    const list = wJson.websites ?? [];
    setWebsites(list);
    setSuites(sJson.suites ?? []);
    if (list[0] && !selectedWebsiteId) {
      setSelectedWebsiteId(list[0].id);
    }
  };

  useEffect(() => {
    Promise.all([fetch("/api/websites"), fetch("/api/suites")])
      .then(async ([wRes, sRes]) => {
        const wJson = (await wRes.json()) as { websites?: WebsiteRecord[] };
        const sJson = (await sRes.json()) as { suites?: SuiteWithCases[] };
        const list = wJson.websites ?? [];
        setWebsites(list);
        setSuites(sJson.suites ?? []);
        if (list[0]) setSelectedWebsiteId((prev) => prev || list[0]!.id);
      })
      .catch(() => {});
  }, []);

  const handleStartRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWebsiteId) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          websiteId: selectedWebsiteId,
          mode,
          nlPrompt: mode === "nl" ? nlPrompt : null,
        }),
      });
      const data = (await res.json()) as { run?: { id: string }; error?: string };
      if (!res.ok || !data.run) {
        setError(data.error ?? "Failed to queue test run");
        return;
      }
      router.push(`/app/live/${data.run.id}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCaseToDraft = () => {
    if (!caseName.trim() || !caseInstruction.trim()) return;
    setPendingCases((prev) => [...prev, { name: caseName.trim(), instruction: caseInstruction.trim() }]);
    setCaseName("");
    setCaseInstruction("");
  };

  const handleCreateSuite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWebsiteId || !suiteName.trim() || pendingCases.length === 0) return;
    setError(null);
    const res = await fetch("/api/suites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        websiteId: selectedWebsiteId,
        name: suiteName.trim(),
        mode: "custom",
        cases: pendingCases,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Failed to create test suite");
      return;
    }
    setSuiteName("");
    setPendingCases([]);
    await loadData();
  };

  const handleRunSuite = async (suite: SuiteWithCases) => {
    setError(null);
    const res = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        websiteId: suite.website_id,
        suiteId: suite.id,
        mode: "custom",
      }),
    });
    const data = (await res.json()) as { run?: { id: string }; error?: string };
    if (res.ok && data.run) {
      router.push(`/app/live/${data.run.id}`);
    } else {
      setError(data.error ?? "Could not run suite");
    }
  };

  const handleDeleteSuite = async (id: string) => {
    await fetch(`/api/suites/${id}`, { method: "DELETE" });
    await loadData();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Website Testing</h1>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Launch automatic Playwright website audits, natural-language user journeys, or multi-step custom test suites.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      {websites.length === 0 ? (
        <EmptyState
          icon={<Play className="h-5 w-5" />}
          title="No websites registered yet"
          description="Register an authorized website in Projects before running browser tests."
          action={
            <Link
              href="/app/projects"
              className="inline-flex h-9 items-center rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white"
            >
              Add Website
            </Link>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Test Runner */}
          <Panel className="p-5 lg:col-span-7">
            <h2 className="text-sm font-semibold">Launch Automated Test Session</h2>
            <form onSubmit={handleStartRun} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Target Website
                </label>
                <Select
                  value={selectedWebsiteId}
                  onChange={(e) => setSelectedWebsiteId(e.target.value)}
                >
                  {websites.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.url})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Execution Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode("auto")}
                    className={`rounded-md border p-3 text-left transition-colors ${
                      mode === "auto"
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border)] bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <div className="text-xs font-semibold">Automatic Full Audit</div>
                    <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                      Crawls pages, broken links/images, JS/network errors, responsive viewports & WCAG checks.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("nl")}
                    className={`rounded-md border p-3 text-left transition-colors ${
                      mode === "nl"
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border)] bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Natural-Language Journey
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                      Translates plain-English steps into safe Playwright clicks, assertions & form validation.
                    </div>
                  </button>
                </div>
              </div>

              {mode === "nl" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                    Test Instructions
                  </label>
                  <Textarea
                    rows={4}
                    required
                    value={nlPrompt}
                    onChange={(e) => setNlPrompt(e.target.value)}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[
                      "Open website, navigate to pricing, verify signup button works, and check invalid email validation.",
                      "Open website, run accessibility audit, test responsive layout on mobile and tablet.",
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setNlPrompt(preset)}
                        className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]"
                      >
                        Use template
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <Button type="submit" disabled={submitting}>
                <Play className="h-4 w-4" />
                {submitting ? "Queueing Run..." : "Run in Live Playwright Browser"}
              </Button>
            </form>
          </Panel>

          {/* Custom Test Suites Builder */}
          <Panel className="p-5 lg:col-span-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <ListChecks className="h-4 w-4 text-[var(--accent)]" />
              Create Custom Multi-Step Suite
            </h2>
            <form onSubmit={handleCreateSuite} className="mt-4 space-y-3">
              <Input
                required
                value={suiteName}
                onChange={(e) => setSuiteName(e.target.value)}
                placeholder="Suite Name (e.g. Checkout & Signup Regression)"
              />
              <div className="rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] p-3 space-y-2">
                <Input
                  value={caseName}
                  onChange={(e) => setCaseName(e.target.value)}
                  placeholder="Step/Case Name"
                />
                <Input
                  value={caseInstruction}
                  onChange={(e) => setCaseInstruction(e.target.value)}
                  placeholder="Instruction (e.g. Navigate to pricing, verify signup button)"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleAddCaseToDraft}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Case to Suite
                </Button>
              </div>

              {pendingCases.length > 0 && (
                <div className="space-y-1 text-xs">
                  {pendingCases.map((c, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded border border-[var(--border)] px-2.5 py-1.5"
                    >
                      <span className="truncate font-medium">
                        {idx + 1}. {c.name}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingCases((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-[var(--text-subtle)] hover:text-[var(--danger)]"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <Button
                type="submit"
                variant="secondary"
                disabled={!suiteName.trim() || pendingCases.length === 0}
                className="w-full"
              >
                Save Test Suite ({pendingCases.length} cases)
              </Button>
            </form>
          </Panel>
        </div>
      )}

      {/* Existing Custom Suites */}
      {suites.length > 0 && (
        <Panel>
          <div className="border-b border-[var(--border)] px-5 py-3">
            <h2 className="text-sm font-semibold">Saved Test Suites</h2>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {suites.map((suite) => (
              <div
                key={suite.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{suite.name}</span>
                    <StatusBadge status={suite.mode} />
                    <span className="font-mono text-[11px] text-[var(--text-subtle)]">
                      {suite.cases.length} case(s)
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">
                    {suite.cases.map((c) => c.name).join(" -> ")}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => handleRunSuite(suite)}>
                    <Play className="h-3.5 w-3.5" />
                    Execute Suite
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDeleteSuite(suite.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[var(--text-subtle)]" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
