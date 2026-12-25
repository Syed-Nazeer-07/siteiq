"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Globe, Play, Shield } from "lucide-react";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { Button, Input, Panel } from "@/components/ui/primitives";

export function OnboardingWizard({
  initialWorkspaceId,
  initialWorkspaceName,
}: {
  initialWorkspaceId: string | null;
  initialWorkspaceName: string | null;
}) {
  const router = useRouter();
  const [step, setStep] = useState<number>(initialWorkspaceId ? 2 : 1);
  const [workspaceId, setWorkspaceId] = useState<string | null>(initialWorkspaceId);
  const [workspaceName, setWorkspaceName] = useState(initialWorkspaceName ?? "");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("Production Web");

  const [websiteName, setWebsiteName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [ownershipConfirmed, setOwnershipConfirmed] = useState(true);
  const [websiteId, setWebsiteId] = useState<string | null>(null);

  const [competitorName, setCompetitorName] = useState("");
  const [competitorUrl, setCompetitorUrl] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleWorkspaceStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const wsRes = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: workspaceName }),
      });
      const wsData = (await wsRes.json()) as { workspace?: { id: string }; error?: string };
      if (!wsRes.ok || !wsData.workspace) {
        setError(wsData.error ?? "Failed to create workspace");
        return;
      }
      setWorkspaceId(wsData.workspace.id);
      setStep(2);
    } finally {
      setLoading(false);
    }
  };

  const handleWebsiteStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId) return;
    setError(null);
    setLoading(true);
    try {
      let activeProjId = projectId;
      if (!activeProjId) {
        const pRes = await fetch("/api/projects", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-workspace-id": workspaceId,
          },
          body: JSON.stringify({ name: projectName }),
        });
        const pData = (await pRes.json()) as { project?: { id: string }; error?: string };
        if (!pRes.ok || !pData.project) {
          setError(pData.error ?? "Failed to create initial project");
          return;
        }
        activeProjId = pData.project.id;
        setProjectId(activeProjId);
      }

      const wRes = await fetch("/api/websites", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-workspace-id": workspaceId,
        },
        body: JSON.stringify({
          projectId: activeProjId,
          name: websiteName,
          url: websiteUrl,
          isAuthorized: ownershipConfirmed,
          ownershipConfirmed,
        }),
      });
      const wData = (await wRes.json()) as { website?: { id: string }; error?: string };
      if (!wRes.ok || !wData.website) {
        setError(wData.error ?? "Failed to register website");
        return;
      }
      setWebsiteId(wData.website.id);
      setStep(3);
    } finally {
      setLoading(false);
    }
  };

  const handleCompetitorStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceId) return;
    setError(null);

    if (!competitorName.trim() || !competitorUrl.trim()) {
      setStep(4);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/competitors", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-workspace-id": workspaceId,
        },
        body: JSON.stringify({
          name: competitorName,
          url: competitorUrl,
          projectId,
          respectRobotsTxt: true,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to add competitor");
        return;
      }
      setStep(4);
    } finally {
      setLoading(false);
    }
  };

  const handleLaunchFirstTest = async () => {
    if (!workspaceId || !websiteId) {
      router.push("/app");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-workspace-id": workspaceId,
        },
        body: JSON.stringify({
          websiteId,
          mode: "auto",
        }),
      });
      const data = (await res.json()) as { run?: { id: string }; error?: string };
      if (!res.ok || !data.run) {
        setError(data.error ?? "Could not start test run");
        return;
      }
      router.push(`/app/live/${data.run.id}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-subtle)] px-4 py-12">
      <div className="mx-auto max-w-xl">
        <div className="mb-8 flex items-center justify-between">
          <SiteIQLogo />
          <span className="font-mono text-xs text-[var(--text-subtle)]">
            Step {step} of 4
          </span>
        </div>

        <div className="mb-6 grid grid-cols-4 gap-2">
          {["Workspace", "Website", "Competitor", "First Test"].map((label, idx) => {
            const n = idx + 1;
            const done = step > n;
            const active = step === n;
            return (
              <div key={label} className="space-y-1.5">
                <div
                  className={`h-1.5 rounded-full ${
                    done || active ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"
                  }`}
                />
                <div
                  className={`text-xs font-medium ${
                    active ? "text-[var(--text)]" : "text-[var(--text-subtle)]"
                  }`}
                >
                  {label}
                </div>
              </div>
            );
          })}
        </div>

        <Panel className="p-6">
          {error && (
            <div className="mb-4 rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
              {error}
            </div>
          )}

          {step === 1 && (
            <form onSubmit={handleWorkspaceStep} className="space-y-4">
              <h1 className="text-lg font-semibold">Create your workspace</h1>
              <p className="text-xs text-[var(--text-muted)]">
                Workspaces isolate projects, credentials, test history, and team access.
              </p>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Workspace Name
                </label>
                <Input
                  required
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Acme Engineering"
                />
              </div>
              <Button type="submit" disabled={loading}>
                Continue
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={handleWebsiteStep} className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
                <Globe className="h-4 w-4" />
                Initial Website Onboarding
              </div>
              <h1 className="text-lg font-semibold">Connect your first website</h1>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Project Name
                </label>
                <Input
                  required
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Website Name
                </label>
                <Input
                  required
                  value={websiteName}
                  onChange={(e) => setWebsiteName(e.target.value)}
                  placeholder="Marketing Site"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Website URL
                </label>
                <Input
                  type="url"
                  required
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://example.com"
                />
              </div>
              <label className="flex items-start gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-xs">
                <input
                  type="checkbox"
                  checked={ownershipConfirmed}
                  onChange={(e) => setOwnershipConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-[var(--text-muted)]">
                  I own or am explicitly authorized to run automated tests against this website.
                </span>
              </label>
              <div className="flex justify-between pt-2">
                <Button type="button" variant="ghost" onClick={() => router.push("/app")}>
                  Skip to Dashboard
                </Button>
                <Button type="submit" disabled={loading}>
                  Save Website
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </form>
          )}

          {step === 3 && (
            <form onSubmit={handleCompetitorStep} className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
                <Shield className="h-4 w-4" />
                Optional Competitor Setup
              </div>
              <h1 className="text-lg font-semibold">Track a public competitor website</h1>
              <p className="text-xs text-[var(--text-muted)]">
                SiteIQ monitors public pages respectfully (checking robots.txt) and tracks meaningful
                pricing, feature, and positioning changes.
              </p>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Competitor Name
                </label>
                <Input
                  value={competitorName}
                  onChange={(e) => setCompetitorName(e.target.value)}
                  placeholder="Competitor Co"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Public URL
                </label>
                <Input
                  type="url"
                  value={competitorUrl}
                  onChange={(e) => setCompetitorUrl(e.target.value)}
                  placeholder="https://competitor.example.com"
                />
              </div>
              <div className="flex justify-between pt-2">
                <Button type="button" variant="ghost" onClick={() => setStep(4)}>
                  Skip Step
                </Button>
                <Button type="submit" disabled={loading}>
                  Save & Continue
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </form>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--success)]">
                <Check className="h-4 w-4" />
                Ready for Verification
              </div>
              <h1 className="text-lg font-semibold">Run your first automated browser audit</h1>
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                SiteIQ will launch an isolated Playwright Chromium session for{" "}
                <span className="font-mono text-[var(--text)]">{websiteUrl || "your website"}</span>,
                verify links, images, JavaScript console errors, responsive viewports, and
                accessibility checks, and stream real screenshots into the Live Execution console.
              </p>
              <div className="flex justify-between pt-2">
                <Button type="button" variant="secondary" onClick={() => router.push("/app")}>
                  Go to Dashboard
                </Button>
                <Button type="button" onClick={handleLaunchFirstTest} disabled={loading}>
                  <Play className="h-4 w-4" />
                  {loading ? "Starting Run..." : "Launch First Test"}
                </Button>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
