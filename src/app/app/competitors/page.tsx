"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Camera, GitCompare, Plus, Trash2 } from "lucide-react";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Panel,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";
import type {
  CompetitorChangeRecord,
  CompetitorRecord,
  WebsiteSnapshotRecord,
} from "@/lib/db/types";

interface CompareResponse {
  fromSnapshot: WebsiteSnapshotRecord;
  toSnapshot: WebsiteSnapshotRecord;
  comparison: {
    hasMeaningfulChanges: boolean;
    changes: Array<{ category: string; severity: string; title: string; summary: string }>;
    lineDiffs: Array<{ added?: boolean; removed?: boolean; value: string }>;
  };
}

export default function CompetitorsPage() {
  const [competitors, setCompetitors] = useState<CompetitorRecord[]>([]);
  const [changes, setChanges] = useState<CompetitorChangeRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [snapshots, setSnapshots] = useState<WebsiteSnapshotRecord[]>([]);
  const [fromSnapId, setFromSnapId] = useState<string>("");
  const [toSnapId, setToSnapId] = useState<string>("");
  const [compareData, setCompareData] = useState<CompareResponse | null>(null);
  const [sliderPct, setSliderPct] = useState(50);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [industry, setIndustry] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadCompetitors = useCallback(async () => {
    const res = await fetch("/api/competitors");
    const json = (await res.json()) as {
      competitors?: CompetitorRecord[];
      changes?: CompetitorChangeRecord[];
    };
    const list = json.competitors ?? [];
    setCompetitors(list);
    setChanges(json.changes ?? []);
    if (list[0] && !selectedId) {
      setSelectedId(list[0].id);
    }
  }, [selectedId]);

  const loadCompetitorDetail = useCallback(async (id: string) => {
    if (!id) return;
    const res = await fetch(`/api/competitors/${id}`);
    if (!res.ok) return;
    const json = (await res.json()) as {
      snapshots?: WebsiteSnapshotRecord[];
      changes?: CompetitorChangeRecord[];
    };
    const completed = (json.snapshots ?? []).filter((s) => s.status === "completed");
    setSnapshots(json.snapshots ?? []);
    if (completed.length >= 2) {
      setToSnapId(completed[0]!.id);
      setFromSnapId(completed[1]!.id);
    } else {
      setFromSnapId("");
      setToSnapId("");
      setCompareData(null);
    }
  }, []);

  useEffect(() => {
    fetch("/api/competitors")
      .then((r) => r.json())
      .then((json: { competitors?: CompetitorRecord[]; changes?: CompetitorChangeRecord[] }) => {
        const list = json.competitors ?? [];
        setCompetitors(list);
        setChanges(json.changes ?? []);
        if (list[0]) setSelectedId((prev) => prev || list[0]!.id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    fetch(`/api/competitors/${selectedId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          json: {
            snapshots?: WebsiteSnapshotRecord[];
            changes?: CompetitorChangeRecord[];
          } | null
        ) => {
          if (!json) return;
          const completed = (json.snapshots ?? []).filter((s) => s.status === "completed");
          setSnapshots(json.snapshots ?? []);
          if (completed.length >= 2) {
            setToSnapId(completed[0]!.id);
            setFromSnapId(completed[1]!.id);
          } else {
            setFromSnapId("");
            setToSnapId("");
            setCompareData(null);
          }
        }
      )
      .catch(() => {});
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || !fromSnapId || !toSnapId || fromSnapId === toSnapId) return;
    fetch(`/api/competitors/${selectedId}/compare?from=${fromSnapId}&to=${toSnapId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: CompareResponse | null) => setCompareData(d))
      .catch(() => {});
  }, [selectedId, fromSnapId, toSnapId]);

  const addCompetitor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/competitors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, url, industry, respectRobotsTxt: true }),
    });
    const data = (await res.json()) as { competitor?: CompetitorRecord; error?: string };
    if (!res.ok) {
      setError(data.error ?? "Failed to add competitor");
      return;
    }
    setName("");
    setUrl("");
    setIndustry("");
    setModalOpen(false);
    if (data.competitor) setSelectedId(data.competitor.id);
    await loadCompetitors();
  };

  const captureSnapshot = async (id: string) => {
    setError(null);
    const res = await fetch(`/api/competitors/${id}/snapshot`, { method: "POST" });
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setError(data.error ?? "Could not queue snapshot");
      return;
    }
    setTimeout(() => {
      void loadCompetitorDetail(id);
      void loadCompetitors();
    }, 1500);
  };

  const deleteCompetitor = async (id: string) => {
    await fetch(`/api/competitors/${id}`, { method: "DELETE" });
    setSelectedId("");
    await loadCompetitors();
  };

  const completedSnaps = snapshots.filter((s) => s.status === "completed");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Competitor Intelligence</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Track public pricing, product features, navigation, positioning, and tech stack changes with noise filtering.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Add Competitor
        </Button>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      {competitors.length === 0 ? (
        <EmptyState
          icon={<GitCompare className="h-5 w-5" />}
          title="No competitors tracked yet"
          description="Add a public competitor URL to capture snapshots, detect business updates, and inspect visual before/after diffs."
          action={
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Competitor
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Competitor List */}
          <Panel className="lg:col-span-4">
            <div className="border-b border-[var(--border)] px-4 py-3 text-xs font-semibold">
              Tracked Competitors ({competitors.length})
            </div>
            <div className="divide-y divide-[var(--border)]">
              {competitors.map((comp) => (
                <div
                  key={comp.id}
                  onClick={() => setSelectedId(comp.id)}
                  className={`cursor-pointer px-4 py-3 transition-colors hover:bg-[var(--bg-subtle)] ${
                    selectedId === comp.id ? "bg-[var(--accent-soft)]" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{comp.name}</span>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={(e) => {
                          e.stopPropagation();
                          void captureSnapshot(comp.id);
                        }}
                      >
                        <Camera className="h-3 w-3" />
                        Snapshot
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteCompetitor(comp.id);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[var(--text-subtle)]" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] text-[var(--text-muted)]">
                    {comp.url}
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--text-subtle)]">
                    {comp.last_snapshot_at
                      ? `Last snapshot: ${new Date(comp.last_snapshot_at).toLocaleString()}`
                      : "No snapshot captured yet"}
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          {/* Snapshots & Visual Before/After Comparison */}
          <div className="space-y-6 lg:col-span-8">
            <Panel className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Before / After Comparison</h2>
                {completedSnaps.length >= 2 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Select
                      value={fromSnapId}
                      onChange={(e) => setFromSnapId(e.target.value)}
                      className="w-48"
                    >
                      {completedSnaps.map((s) => (
                        <option key={s.id} value={s.id}>
                          From: {new Date(s.captured_at).toLocaleString()}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={toSnapId}
                      onChange={(e) => setToSnapId(e.target.value)}
                      className="w-48"
                    >
                      {completedSnaps.map((s) => (
                        <option key={s.id} value={s.id}>
                          To: {new Date(s.captured_at).toLocaleString()}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>

              {completedSnaps.length < 2 ? (
                <div className="mt-4 text-xs text-[var(--text-muted)]">
                  Capture at least two snapshots ({snapshots.length} recorded so far) to compare visual screenshots and normalized copy changes.
                </div>
              ) : (
                compareData && (
                  <div className="mt-4 space-y-5">
                    {/* Visual Screenshot Slider */}
                    {compareData.fromSnapshot.screenshot_id &&
                      compareData.toSnapshot.screenshot_id && (
                        <div>
                          <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-muted)]">
                            <span>Visual Screenshot Comparison (Before vs After)</span>
                            <input
                              type="range"
                              min={5}
                              max={95}
                              value={sliderPct}
                              onChange={(e) => setSliderPct(Number(e.target.value))}
                              aria-label="Comparison slider"
                            />
                          </div>
                          <div className="relative h-72 overflow-hidden rounded-md border border-[var(--border)] bg-white">
                            <img
                              src={`/api/screenshots/${compareData.toSnapshot.screenshot_id}`}
                              alt="After snapshot"
                              className="h-full w-full object-contain object-left-top"
                            />
                            <div
                              className="absolute inset-0 overflow-hidden border-r-2 border-[var(--accent)] bg-white"
                              style={{ width: `${sliderPct}%` }}
                            >
                              <img
                                src={`/api/screenshots/${compareData.fromSnapshot.screenshot_id}`}
                                alt="Before snapshot"
                                className="h-full w-full object-contain object-left-top"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                    {/* Structured Changes */}
                    <div>
                      <div className="mb-2 text-xs font-semibold">
                        Classified Business Changes ({compareData.comparison.changes.length})
                      </div>
                      {compareData.comparison.changes.length === 0 ? (
                        <div className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-xs text-[var(--text-muted)]">
                          No meaningful business or structural changes detected between these two snapshots (dynamic noise filtered).
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {compareData.comparison.changes.map((c, idx) => (
                            <div
                              key={idx}
                              className="rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <StatusBadge status={c.severity} />
                                <span className="font-mono uppercase text-[var(--text-subtle)]">
                                  {c.category}
                                </span>
                                <span className="font-semibold">{c.title}</span>
                              </div>
                              <p className="mt-1 text-[var(--text-muted)]">{c.summary}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Normalized Text Diff */}
                    <div>
                      <div className="mb-2 text-xs font-semibold">Normalized Text Diff</div>
                      <div className="max-h-56 overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] p-3 font-mono text-[11px]">
                        {compareData.comparison.lineDiffs
                          .filter((d) => d.added || d.removed)
                          .slice(0, 40)
                          .map((d, i) => (
                            <div
                              key={i}
                              className={
                                d.added
                                  ? "bg-[var(--success-soft)] text-[var(--success)]"
                                  : "bg-[var(--danger-soft)] text-[var(--danger)]"
                              }
                            >
                              {d.added ? "+ " : "- "}
                              {d.value.trim()}
                            </div>
                          ))}
                      </div>
                    </div>
                  </div>
                )
              )}
            </Panel>

            {/* Change History Feed */}
            <Panel>
              <div className="border-b border-[var(--border)] px-4 py-3 text-sm font-semibold">
                Detected Changes Feed ({changes.length})
              </div>
              {changes.length === 0 ? (
                <div className="p-4 text-xs text-[var(--text-muted)]">
                  No meaningful competitor changes recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {changes.map((ch) => (
                    <div key={ch.id} className="space-y-1 px-4 py-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={ch.severity} />
                          <span className="font-mono text-[11px] uppercase text-[var(--text-subtle)]">
                            {ch.category}
                          </span>
                          <span className="font-semibold">{ch.title}</span>
                        </div>
                        <span className="font-mono text-[11px] text-[var(--text-subtle)]">
                          {new Date(ch.detected_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[var(--text-muted)]">{ch.summary}</p>
                      {ch.ai_positioning_summary && (
                        <div className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] p-2 text-[11px] text-[var(--text-muted)]">
                          {ch.ai_positioning_summary}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Competitor"
        description="Tracks publicly accessible pages while respecting robots.txt."
      >
        <form onSubmit={addCompetitor} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Name</label>
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Competitor"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              Public URL
            </label>
            <Input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://competitor.com"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              Category / Industry (optional)
            </label>
            <Input
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              placeholder="Developer Tools"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Competitor</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
