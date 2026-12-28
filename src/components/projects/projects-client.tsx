"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { FolderPlus, Globe, Lock, Play, Plus, ShieldCheck, Trash2 } from "lucide-react";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Panel,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";
import type { ProjectRecord, WebsiteRecord } from "@/lib/db/types";

export type SafeWebsite = Omit<WebsiteRecord, "encrypted_credentials"> & {
  hasCredentials: boolean;
};

export function ProjectsClient({
  initialProjects,
  initialWebsites,
}: {
  initialProjects: ProjectRecord[];
  initialWebsites: SafeWebsite[];
}) {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectRecord[]>(initialProjects);
  const [websites, setWebsites] = useState<SafeWebsite[]>(initialWebsites);
  const [error, setError] = useState<string | null>(null);

  const [projModal, setProjModal] = useState(false);
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");

  const [siteModal, setSiteModal] = useState(false);
  const [siteProjectId, setSiteProjectId] = useState(initialProjects[0]?.id ?? "");
  const [siteName, setSiteName] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  const [ownershipConfirmed, setOwnershipConfirmed] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(true);
  const [credEmail, setCredEmail] = useState("");
  const [credPassword, setCredPassword] = useState("");

  const reload = async () => {
    const [pRes, wRes] = await Promise.all([fetch("/api/projects"), fetch("/api/websites")]);
    const pJson = (await pRes.json()) as { projects?: ProjectRecord[] };
    const wJson = (await wRes.json()) as { websites?: SafeWebsite[] };
    const pList = pJson.projects ?? [];
    setProjects(pList);
    setWebsites(wJson.websites ?? []);
    if (pList[0] && !siteProjectId) setSiteProjectId(pList[0].id);
  };

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: projName, description: projDesc }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Failed to create project");
      return;
    }
    setProjName("");
    setProjDesc("");
    setProjModal(false);
    await reload();
  };

  const createWebsite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    let projectId = siteProjectId || projects[0]?.id;
    if (!projectId) {
      const created = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "My websites" }),
      });
      const body = (await created.json()) as { project?: { id: string }; error?: string };
      if (!body.project) {
        setError(body.error ?? "Failed to create website");
        return;
      }
      projectId = body.project.id;
      setSiteProjectId(projectId);
    }
    const res = await fetch("/api/websites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId,
        name: siteName,
        url: siteUrl,
        ownershipConfirmed,
        isAuthorized,
        testCredentials:
          credEmail || credPassword ? { email: credEmail, password: credPassword } : undefined,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Failed to create website");
      return;
    }
    setSiteName("");
    setSiteUrl("");
    setCredEmail("");
    setCredPassword("");
    setSiteModal(false);
    await reload();
  };

  const runQuickAudit = async (websiteId: string) => {
    const res = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ websiteId, mode: "auto" }),
    });
    const data = (await res.json()) as { run?: { id: string }; error?: string };
    if (res.ok && data.run) {
      router.push(`/app/live/${data.run.id}`);
    } else {
      setError(data.error ?? "Could not start audit");
    }
  };

  const deleteWebsite = async (id: string) => {
    if (!window.confirm("Delete this website? Its tests and results are deleted with it.")) return;
    await fetch(`/api/websites/${id}`, { method: "DELETE" });
    await reload();
  };

  const deleteProject = async (id: string) => {
    if (!window.confirm("Delete this project and every website in it?")) return;
    await fetch(`/api/projects/${id}`, { method: "DELETE" });
    await reload();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="display text-3xl">Websites</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            The websites you are allowed to test, grouped into projects.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setProjModal(true)}>
            <FolderPlus className="h-4 w-4" />
            New Project
          </Button>
          <Button
            onClick={() => {
              if (!siteProjectId && projects[0]) setSiteProjectId(projects[0].id);
              setSiteModal(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Website
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-[4px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      {projects.length === 0 ? (
        <EmptyState
          icon={<FolderPlus className="h-5 w-5" />}
          title="Add your first website"
          description="Enter its address and confirm you are allowed to test it. You can group websites into projects later."
          action={
            <Button onClick={() => setSiteModal(true)}>
              <Plus className="h-4 w-4" />
              Add Website
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {projects.map((project) => {
            const projWebsites = websites.filter((w) => w.project_id === project.id);
            return (
              <Panel key={project.id}>
                <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
                  <div>
                    <h2 className="text-sm font-semibold">{project.name}</h2>
                    {project.description && (
                      <p className="text-xs text-[var(--text-muted)]">{project.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {projects.length > 1 && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSiteProjectId(project.id);
                          setSiteModal(true);
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add here
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => deleteProject(project.id)}
                      title="Delete project"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[var(--danger)]" />
                    </Button>
                  </div>
                </div>

                {projWebsites.length === 0 ? (
                  <div className="px-5 py-6 text-xs text-[var(--text-muted)]">
                    No websites added to this project yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {projWebsites.map((site) => (
                      <div
                        key={site.id}
                        className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Globe className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                            <span className="text-sm font-medium">{site.name}</span>
                            {site.is_authorized ? (
                              <StatusBadge status="authorized" />
                            ) : (
                              <StatusBadge status="read_only" />
                            )}
                            {site.hasCredentials && (
                              <span className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-muted)]">
                                <Lock className="h-2.5 w-2.5" /> Encrypted Creds
                              </span>
                            )}
                          </div>
                          <div className="mt-1 truncate font-mono text-xs text-[var(--text-muted)]">
                            {site.url}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button size="sm" onClick={() => runQuickAudit(site.id)}>
                            <Play className="h-3.5 w-3.5" />
                            Run test
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => deleteWebsite(site.id)}
                            aria-label="Delete website"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--text-subtle)]" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
      )}

      <Dialog
        open={projModal}
        onClose={() => setProjModal(false)}
        title="New Project"
        description="Group websites and test suites within your active workspace."
      >
        <form onSubmit={createProject} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              Project Name
            </label>
            <Input
              required
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder="Core SaaS App"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              Description
            </label>
            <Input
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              placeholder="Production customer portal and marketing pages"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setProjModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Project</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={siteModal}
        onClose={() => setSiteModal(false)}
        title="Add website"
        description="Only public websites can be added. Form and sign-in tests need you to confirm you own the site."
      >
        <form onSubmit={createWebsite} className="space-y-4">
          {projects.length > 1 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Project</label>
              <Select
                value={siteProjectId}
                onChange={(e) => setSiteProjectId(e.target.value)}
                required
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              Website Name
            </label>
            <Input
              required
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="Staging Storefront"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              Target URL
            </label>
            <Input
              type="url"
              required
              value={siteUrl}
              onChange={(e) => setSiteUrl(e.target.value)}
              placeholder="https://staging.example.com"
            />
          </div>

          <label className="flex items-start gap-2 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-xs">
            <input
              type="checkbox"
              checked={ownershipConfirmed && isAuthorized}
              onChange={(e) => {
                setOwnershipConfirmed(e.target.checked);
                setIsAuthorized(e.target.checked);
              }}
              className="mt-0.5"
            />
            <span className="text-[var(--text-muted)]">
              <strong className="inline-flex items-center gap-1 text-[var(--text)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
                Ownership & Authorization Confirmed:
              </strong>{" "}
              Enable form validation and test login execution on this website.
            </span>
          </label>

          {ownershipConfirmed && isAuthorized && (
            <div className="grid gap-3 rounded-[4px] border border-[var(--border)] p-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[var(--text-muted)]">
                  Test Login Email (optional)
                </label>
                <Input
                  value={credEmail}
                  onChange={(e) => setCredEmail(e.target.value)}
                  placeholder="qa@example.com"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[var(--text-muted)]">
                  Test Password (encrypted)
                </label>
                <Input
                  type="password"
                  value={credPassword}
                  onChange={(e) => setCredPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSiteModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Add website</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
