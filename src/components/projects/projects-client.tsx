"use client";

import { apiWrite } from "@/lib/api-write";
import { AppLink } from "@/components/ui/app-link";
import { PageHeader } from "@/components/ui/page-header";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Plus, Trash2 } from "lucide-react";
import {
  Button,
  Dialog,
  Input,
  Panel,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";
import { AddWebsiteForm } from "@/components/testing/add-website-form";
import type { ProjectRecord, WebsiteRecord } from "@/lib/db/types";

export type SafeWebsite = Omit<WebsiteRecord, "encrypted_credentials"> & {
  hasCredentials: boolean;
};

export function ProjectsClient({
  initialProjects,
  initialWebsites,
  latest = {},
}: {
  initialProjects: ProjectRecord[];
  initialWebsites: SafeWebsite[];
  /** The newest finished test of each website that has one. */
  latest?: Record<string, { cover: string | null; issues: number; runId: string }>;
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
    const res = await apiWrite("/api/projects", {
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

  const removeSignIn = async (id: string) => {
    if (!window.confirm("Remove the saved test sign-in for this website?")) return;
    const res = await apiWrite(`/api/websites/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ testCredentials: null }),
    });
    if (!res.ok) setError("Could not remove the test sign-in. Try again.");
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
    await apiWrite(`/api/websites/${id}`, { method: "DELETE" });
    await reload();
  };

  const deleteProject = async (id: string) => {
    if (!window.confirm("Delete this project and every website in it?")) return;
    await apiWrite(`/api/projects/${id}`, { method: "DELETE" });
    await reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Websites"
        description="The websites you are allowed to test."
        actions={
          websites.length > 0 && (
            <>
              <Button variant="ghost" onClick={() => setProjModal(true)}>
                New project
              </Button>
              <Button
                onClick={() => {
                  if (!siteProjectId && projects[0]) setSiteProjectId(projects[0].id);
                  setSiteModal(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add website
              </Button>
            </>
          )
        }
      />

      {error && (
        <div className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      {websites.length === 0 && projects.length < 2 ? (
        <Panel className="max-w-2xl p-6">
          <h2 className="mb-4 text-base font-semibold">Add your first website</h2>
          <AddWebsiteForm onAdded={reload} />
        </Panel>
      ) : (
        <div className="space-y-10">
          {projects.map((project) => {
            const projWebsites = websites.filter((w) => w.project_id === project.id);
            return (
              <section key={project.id}>
                {projects.length > 1 && (
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-xl">{project.name}</h2>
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
                )}

                {projWebsites.length === 0 ? (
                  <div className="rounded-md border-2 border-dashed border-[var(--border-strong)] px-5 py-8 text-sm text-[var(--text-muted)]">
                    No websites added to this project yet.
                  </div>
                ) : (
                  <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                    {projWebsites.map((site) => {
                      const last = latest[site.id];
                      return (
                        <li key={site.id} className="flex min-w-0 flex-col overflow-hidden rounded-md border-2 border-[var(--rule)]">
                          {last?.cover ? (
                            <AppLink href={`/app/live/${last.runId}`}>
                              <img src={`/api/screenshots/${last.cover}`} alt={`${site.name} as the last test saw it`} loading="lazy" className="aspect-[16/10] w-full object-cover object-top" />
                            </AppLink>
                          ) : (
                            <p className="display flex aspect-[16/10] items-center justify-center bg-[var(--bg-subtle)] text-2xl">
                              {last ? "No screenshot" : "Not tested yet"}
                            </p>
                          )}
                          <div className="flex flex-1 flex-col gap-3 border-t-2 border-[var(--rule)] p-4">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="display min-w-0 truncate text-xl">{site.name}</span>
                                {!site.is_authorized && <StatusBadge status="read_only" />}
                                {last && (
                                  <span className={`rounded-[3px] px-2 py-0.5 text-xs font-bold ${last.issues ? "bg-[var(--highlight)] text-[#0c2226]" : "bg-[var(--success-soft)] text-[var(--success)]"}`}>
                                    {last.issues === 0 ? "No issues" : last.issues === 1 ? "1 issue" : `${last.issues} issues`}
                                  </span>
                                )}
                              </div>
                              <div className="truncate text-sm text-[var(--text-muted)]">{site.url}</div>
                              {site.hasCredentials && (
                                <button type="button" onClick={() => removeSignIn(site.id)} className="mt-1 text-xs text-[var(--text-muted)] underline hover:text-[var(--danger)]">
                                  Remove test sign-in
                                </button>
                              )}
                            </div>
                            <div className="mt-auto flex items-center justify-between gap-2">
                              <Button size="sm" onClick={() => runQuickAudit(site.id)}>
                                <Play className="h-3.5 w-3.5" />
                                Run test
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => deleteWebsite(site.id)} aria-label="Delete website">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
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
        description="Only public websites can be added."
      >
        {projects.length > 1 && (
          <label className="mb-3 block text-sm font-medium">
            Project
            <Select value={siteProjectId} onChange={(e) => setSiteProjectId(e.target.value)} className="mt-1.5">
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        <AddWebsiteForm
          projectId={projects.length > 1 ? siteProjectId || projects[0]?.id : projects[0]?.id}
          existing={websites}
          onAdded={async () => {
            setSiteModal(false);
            await reload();
          }}
        />
      </Dialog>
    </div>
  );
}
