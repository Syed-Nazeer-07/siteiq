"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ListChecks, Play, Plus, Sparkles, Trash2 } from "lucide-react";
import { apiWrite } from "@/lib/api-write";
import { Facts } from "@/components/ui/facts";
import { PageHeader } from "@/components/ui/page-header";
import { AddWebsiteForm, type AddedWebsite } from "@/components/testing/add-website-form";
import { StepPreview } from "@/components/testing/step-preview";
import {
  Button,
  Input,
  Panel,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui/primitives";
import type { TestCaseRecord, TestSuiteRecord, WebsiteRecord } from "@/lib/db/types";

export type SuiteWithCases = TestSuiteRecord & { cases: TestCaseRecord[] };

export function NewTestClient({
  initialWebsites,
  initialSuites,
}: {
  initialWebsites: WebsiteRecord[];
  initialSuites: SuiteWithCases[];
}) {
  const router = useRouter();
  const [websites, setWebsites] = useState<AddedWebsite[]>(initialWebsites);
  const [suites, setSuites] = useState<SuiteWithCases[]>(initialSuites);
  const [selectedWebsiteId, setSelectedWebsiteId] = useState(initialWebsites[0]?.id ?? "");
  const [mode, setMode] = useState<"auto" | "nl" | "custom">("auto");
  const [nlPrompt, setNlPrompt] = useState(
    "Open my website, navigate to the pricing page, verify that the signup button works, and check whether the registration form validates invalid email addresses."
  );

  const [suiteName, setSuiteName] = useState("");
  const [caseName, setCaseName] = useState("");
  const [caseInstruction, setCaseInstruction] = useState("");
  const [pendingCases, setPendingCases] = useState<Array<{ name: string; instruction: string }>>([]);

  const [submitting, setSubmitting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedUrl = websites.find((w) => w.id === selectedWebsiteId)?.url ?? "https://example.com/";

  const loadData = async () => {
    const [wRes, sRes] = await Promise.all([fetch("/api/websites"), fetch("/api/suites")]);
    const wJson = (await wRes.json()) as { websites?: AddedWebsite[] };
    const sJson = (await sRes.json()) as { suites?: SuiteWithCases[] };
    const list = wJson.websites ?? [];
    setWebsites(list);
    setSuites(sJson.suites ?? []);
    if (list[0] && !selectedWebsiteId) {
      setSelectedWebsiteId(list[0].id);
    }
  };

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
        setSubmitting(false);
        return;
      }
      router.push(`/app/live/${data.run.id}`);
    } catch {
      setError("Could not reach SiteIQ. Check your connection and try again.");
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
    const res = await apiWrite("/api/suites", {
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
    if (!window.confirm("Delete this saved set of tests?")) return;
    await apiWrite(`/api/suites/${id}`, { method: "DELETE" });
    await loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="New test"
        description="SiteIQ opens your website in a real browser, takes screenshots and lists what it finds."
      />

      {error && (
        <div className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      {websites.length === 0 ? (
        <Panel className="max-w-2xl p-6">
          <h2 className="mb-1 text-xl font-bold">First, add your website</h2>
          <p className="mb-5 text-sm text-[var(--text-muted)]">You only do this once.</p>
          <AddWebsiteForm
            onAdded={(website) => {
              setWebsites([website]);
              setSelectedWebsiteId(website.id);
            }}
          />
        </Panel>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="min-w-0 space-y-6">
          <Panel className="p-5 sm:p-6">
            {adding && (
              <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
                <AddWebsiteForm
                  onAdded={(website) => {
                    setWebsites((list) => [...list, website]);
                    setSelectedWebsiteId(website.id);
                    setAdding(false);
                  }}
                />
              </div>
            )}
            <form onSubmit={handleStartRun} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium">
                  Website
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
                <button
                  type="button"
                  onClick={() => setAdding((v) => !v)}
                  className="mt-2 text-sm font-semibold text-[var(--accent)] hover:underline"
                >
                  {adding ? "Cancel adding" : "Add another website"}
                </button>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium">
                  What to test
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode("auto")}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      mode === "auto"
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border)] bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <div className="text-sm font-semibold">Check everything</div>
                    <div className="mt-1 text-sm text-[var(--text-muted)]">
                      Links, images, errors, phone and tablet layouts, and accessibility.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("nl")}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      mode === "nl"
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border)] bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-sm font-semibold">
                      <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Follow my steps
                    </div>
                    <div className="mt-1 text-sm text-[var(--text-muted)]">
                      Describe a journey in plain words and SiteIQ clicks through it.
                    </div>
                  </button>
                </div>
              </div>

              {mode === "nl" && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium">
                    Steps, in plain words
                  </label>
                  <Textarea
                    rows={4}
                    required
                    value={nlPrompt}
                    onChange={(e) => setNlPrompt(e.target.value)}
                  />
                  <StepPreview prompt={nlPrompt} url={selectedUrl} />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[
                      "Open website, navigate to pricing, verify signup button works, and check invalid email validation.",
                      "Open website, run accessibility audit, test responsive layout on mobile and tablet.",
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setNlPrompt(preset)}
                        className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
                      >
                        {preset.includes("pricing") ? "Example: sign up" : "Example: accessibility"}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <Button type="submit" disabled={submitting}>
                <Play className="h-4 w-4" />
                {submitting ? "Starting" : "Start test"}
              </Button>
            </form>
          </Panel>

          <details className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold">
              <ListChecks className="h-4 w-4 text-[var(--accent)]" />
              Save a set of tests to reuse
              <Plus className="ml-auto h-4 w-4 text-[var(--text-muted)]" />
            </summary>
            <form onSubmit={handleCreateSuite} className="mt-4 space-y-3">
              <Input
                required
                value={suiteName}
                onChange={(e) => setSuiteName(e.target.value)}
                placeholder="Name of this set, such as Sign up flow"
              />
              <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-3 space-y-2">
                <Input
                  value={caseName}
                  onChange={(e) => setCaseName(e.target.value)}
                  placeholder="Test name"
                />
                <Input
                  value={caseInstruction}
                  onChange={(e) => setCaseInstruction(e.target.value)}
                  placeholder="Steps, such as open pricing and click sign up"
                />
                <StepPreview prompt={caseInstruction} url={selectedUrl} />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleAddCaseToDraft}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add test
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
                Save set ({pendingCases.length})
              </Button>
            </form>
          </details>
          </div>
          <aside aria-label="What a full test checks">
            <Facts
              stacked
              items={[
                { title: "Links and images", text: "Follows your pages and reports anything that does not load." },
                { title: "Screen sizes", text: "Looks for layouts that break on desktop, tablet and phone." },
                { title: "Accessibility", text: "Checks labels, headings, image text and contrast." },
              ]}
            />
          </aside>
        </div>
      )}

      {/* Existing Custom Suites */}
      {suites.length > 0 && (
        <Panel>
          <div className="border-b border-[var(--border)] px-5 py-3">
            <h2 className="text-sm font-semibold">Saved tests</h2>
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
                    <span className=" text-xs text-[var(--text-subtle)]">
                      {suite.cases.length} tests
                    </span>
                  </div>
                  <div className="mt-1 text-sm text-[var(--text-muted)]">
                    {suite.cases.map((c) => c.name).join(" -> ")}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => handleRunSuite(suite)}>
                    <Play className="h-3.5 w-3.5" />
                    Run
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDeleteSuite(suite.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[var(--text-subtle)]" aria-label={`Delete ${suite.name}`} />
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
