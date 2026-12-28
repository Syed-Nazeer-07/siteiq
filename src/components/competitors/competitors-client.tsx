"use client";

import { apiWrite } from "@/lib/api-write";
import { Facts } from "@/components/ui/facts";
import { PageHeader } from "@/components/ui/page-header";
import React, { useEffect, useRef, useState } from "react";
import { Camera, Columns2, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Panel,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";
import { formatUtcDateTime, formatUtcTime } from "@/lib/format-date";
import type { PricingDiffRow } from "@/lib/competitors/diff";
import type {
  CompetitorChangeRecord,
  CompetitorRecord,
  WebsiteSnapshotRecord,
} from "@/lib/db/types";

interface CompareResponse {
  fromSnapshot: WebsiteSnapshotRecord;
  toSnapshot: WebsiteSnapshotRecord;
  visualDeltaPct: number | null;
  comparison: {
    hasMeaningfulChanges: boolean;
    changes: Array<{ category: string; severity: string; title: string; summary: string }>;
    pricingComparison: PricingDiffRow[];
    lineDiffs: Array<{ added?: boolean; removed?: boolean; value: string }>;
  };
}

export function CompetitorsClient({
  initialCompetitors,
  initialChanges,
  initialSnapshots,
}: {
  initialCompetitors: CompetitorRecord[];
  initialChanges: CompetitorChangeRecord[];
  initialSnapshots: WebsiteSnapshotRecord[];
}) {
  const [competitors, setCompetitors] = useState<CompetitorRecord[]>(initialCompetitors);
  const [changes, setChanges] = useState<CompetitorChangeRecord[]>(initialChanges);
  const [selectedId, setSelectedId] = useState<string>(initialCompetitors[0]?.id ?? "");
  const [snapshots, setSnapshots] = useState<WebsiteSnapshotRecord[]>(initialSnapshots);

  const initialCompleted = initialSnapshots.filter((s) => s.status === "completed");
  const [fromSnapId, setFromSnapId] = useState<string>(initialCompleted[1]?.id ?? "");
  const [toSnapId, setToSnapId] = useState<string>(initialCompleted[0]?.id ?? "");
  const [compareData, setCompareData] = useState<CompareResponse | null>(null);
  const [sliderPct, setSliderPct] = useState(50);
  const [viewMode, setViewMode] = useState<"slider" | "side">("slider");
  const sliderBoxRef = useRef<HTMLDivElement | null>(null);
  const [sliderWidth, setSliderWidth] = useState(720);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [industry, setIndustry] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sliderBoxRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setSliderWidth(w);
    });
    ro.observe(sliderBoxRef.current);
    return () => ro.disconnect();
  }, [compareData, viewMode]);

  const reloadAll = async (targetCompId?: string) => {
    const res = await fetch("/api/competitors");
    const json = (await res.json()) as {
      competitors?: CompetitorRecord[];
      changes?: CompetitorChangeRecord[];
    };
    const list = json.competitors ?? [];
    setCompetitors(list);
    setChanges(json.changes ?? []);
    const activeId = targetCompId ?? (selectedId || list[0]?.id || "");
    if (activeId) {
      setSelectedId(activeId);
      const dRes = await fetch(`/api/competitors/${activeId}`);
      if (dRes.ok) {
        const dJson = (await dRes.json()) as { snapshots?: WebsiteSnapshotRecord[] };
        const snaps = dJson.snapshots ?? [];
        setSnapshots(snaps);
        const completed = snaps.filter((s) => s.status === "completed");
        if (completed.length >= 2) {
          setToSnapId(completed[0]!.id);
          setFromSnapId(completed[1]!.id);
        } else {
          setFromSnapId("");
          setToSnapId("");
          setCompareData(null);
        }
      }
    }
  };

  useEffect(() => {
    if (!selectedId) return;
    fetch(`/api/competitors/${selectedId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { snapshots?: WebsiteSnapshotRecord[] } | null) => {
        if (!json) return;
        const snaps = json.snapshots ?? [];
        setSnapshots(snaps);
        const completed = snaps.filter((s) => s.status === "completed");
        if (completed.length >= 2) {
          setToSnapId(completed[0]!.id);
          setFromSnapId(completed[1]!.id);
        } else {
          setFromSnapId("");
          setToSnapId("");
          setCompareData(null);
        }
      })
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
    const res = await apiWrite("/api/competitors", {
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
    await reloadAll(data.competitor?.id);
  };

  const captureSnapshot = async (id: string) => {
    setError(null);
    const res = await apiWrite(`/api/competitors/${id}/snapshot`, { method: "POST" });
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setError(data.error ?? "Could not queue snapshot");
      return;
    }
    setTimeout(() => {
      void reloadAll(id);
    }, 1800);
  };

  const deleteCompetitor = async (id: string) => {
    if (!window.confirm("Delete this competitor and its snapshots?")) return;
    await apiWrite(`/api/competitors/${id}`, { method: "DELETE" });
    setSelectedId("");
    await reloadAll("");
  };

  const completedSnaps = snapshots.filter((s) => s.status === "completed");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Competitors"
        description="See when a competitor changes pricing, features or wording on their public pages."
        actions={
          competitors.length > 0 && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Add competitor
            </Button>
          )
        }
      />

      {error && (
        <div className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      {competitors.length === 0 ? (
        <EmptyState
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
          <Panel className="lg:col-span-4">
            <div className="border-b border-[var(--border)] px-4 py-3 text-xs font-semibold">
              Tracked ({competitors.length})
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
                  <div className="mt-1 truncate text-xs text-[var(--text-muted)]">
                    {comp.url}
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-subtle)]">
                    {comp.last_snapshot_at
                      ? `Last snapshot: ${formatUtcDateTime(comp.last_snapshot_at)}`
                      : "No snapshot captured yet"}
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <div className="space-y-6 lg:col-span-8">
            <Panel className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="text-sm font-semibold">Before and after</h2>
                  {compareData?.visualDeltaPct !== null && compareData?.visualDeltaPct !== undefined && (
                    <span className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs text-[var(--text-muted)]">
                      Visual delta: {compareData.visualDeltaPct}%
                    </span>
                  )}
                </div>
                {completedSnaps.length >= 2 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Select
                      value={fromSnapId}
                      onChange={(e) => setFromSnapId(e.target.value)}
                      className="w-44"
                    >
                      {completedSnaps.map((s) => (
                        <option key={s.id} value={s.id}>
                          From: {formatUtcTime(s.captured_at, true)}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={toSnapId}
                      onChange={(e) => setToSnapId(e.target.value)}
                      className="w-44"
                    >
                      {completedSnaps.map((s) => (
                        <option key={s.id} value={s.id}>
                          To: {formatUtcTime(s.captured_at, true)}
                        </option>
                      ))}
                    </Select>
                    <div className="inline-flex rounded-full border border-[var(--border)] p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewMode("slider")}
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs ${
                          viewMode === "slider"
                            ? "bg-[var(--surface-muted)] font-medium"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        Slider
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("side")}
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs ${
                          viewMode === "side"
                            ? "bg-[var(--surface-muted)] font-medium"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        <Columns2 className="h-3 w-3" />
                        Side by Side
                      </button>
                    </div>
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
                    {compareData.fromSnapshot.screenshot_id &&
                      compareData.toSnapshot.screenshot_id &&
                      (viewMode === "slider" ? (
                        <div>
                          <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-muted)]">
                            <span>Visual Screenshot Overlay (Before vs After)</span>
                            <input
                              type="range"
                              min={5}
                              max={95}
                              value={sliderPct}
                              onChange={(e) => setSliderPct(Number(e.target.value))}
                              aria-label="Comparison slider"
                            />
                          </div>
                          <div
                            ref={sliderBoxRef}
                            className="relative h-72 w-full overflow-hidden rounded-lg border border-[var(--border)] bg-white"
                          >
                            <img
                              src={`/api/screenshots/${compareData.toSnapshot.screenshot_id}`}
                              alt="After snapshot"
                              className="h-full w-full object-contain object-top"
                            />
                            <div
                              className="absolute inset-y-0 left-0 overflow-hidden border-r-2 border-[var(--accent)] bg-white"
                              style={{ width: `${sliderPct}%` }}
                            >
                              <img
                                src={`/api/screenshots/${compareData.fromSnapshot.screenshot_id}`}
                                alt="Before snapshot"
                                style={{ width: `${sliderWidth}px` }}
                                className="h-full max-w-none object-contain object-top"
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-white">
                            <div className="border-b border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
                              Before
                            </div>
                            <img
                              src={`/api/screenshots/${compareData.fromSnapshot.screenshot_id}`}
                              alt="Before snapshot"
                              className="h-64 w-full object-contain object-top"
                            />
                          </div>
                          <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-white">
                            <div className="border-b border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
                              After
                            </div>
                            <img
                              src={`/api/screenshots/${compareData.toSnapshot.screenshot_id}`}
                              alt="After snapshot"
                              className="h-64 w-full object-contain object-top"
                            />
                          </div>
                        </div>
                      ))}

                    {compareData.comparison.pricingComparison?.length > 0 && (
                      <div>
                        <div className="mb-2 text-xs font-semibold">Pricing Tier Matrix</div>
                        <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
                              <tr>
                                <th className="px-3 py-2">Plan</th>
                                <th className="px-3 py-2">Before</th>
                                <th className="px-3 py-2">After</th>
                                <th className="px-3 py-2">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                              {compareData.comparison.pricingComparison.map((row, idx) => (
                                <tr key={idx}>
                                  <td className="px-3 py-2 capitalize">{row.plan}</td>
                                  <td className="px-3 py-2 text-[var(--text-muted)]">
                                    {row.before ?? "—"}
                                  </td>
                                  <td className="px-3 py-2 font-semibold">{row.after ?? "—"}</td>
                                  <td className="px-3 py-2">
                                    <StatusBadge
                                      status={row.status === "updated" ? "changed" : row.status}
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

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
                              className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <StatusBadge status={c.severity} />
                                <span className=" text-[var(--text-subtle)]">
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

                    <div>
                      <div className="mb-2 text-xs font-semibold">Normalized Text Diff</div>
                      <div className="max-h-56 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-3 text-xs">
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

            <Panel>
              <div className="border-b border-[var(--border)] px-4 py-3 text-sm font-semibold">
                Changes ({changes.length})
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
                          <span className=" text-xs text-[var(--text-subtle)]">
                            {ch.category}
                          </span>
                          <span className="font-semibold">{ch.title}</span>
                        </div>
                        <span className=" text-xs text-[var(--text-subtle)]">
                          {formatUtcDateTime(ch.detected_at)}
                        </span>
                      </div>
                      <p className="text-[var(--text-muted)]">{ch.summary}</p>
                      {ch.ai_positioning_summary && (
                        <div className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] p-2 text-xs text-[var(--text-muted)]">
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

      <Facts
        items={[
          { title: "1. Snapshot", text: "Saves a screenshot and the wording of their public page." },
          { title: "2. Compare", text: "Puts two snapshots side by side." },
          { title: "3. Changes", text: "Lists what differs, such as pricing and features." },
        ]}
      />

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Competitor"
        description="Tracks publicly accessible pages while respecting robots.txt."
      >
        <form onSubmit={addCompetitor} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">Name</label>
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Competitor"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">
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
            <label className="mb-1 block text-sm font-medium">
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
