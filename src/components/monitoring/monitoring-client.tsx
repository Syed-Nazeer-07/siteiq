"use client";

import { apiWrite } from "@/lib/api-write";
import { AppLink } from "@/components/ui/app-link";
import { Facts } from "@/components/ui/facts";
import { PageHeader } from "@/components/ui/page-header";
import React, { useState } from "react";
import { Play, Plus, Trash2 } from "lucide-react";
import { LatencyBarChart, type ChartPoint } from "@/components/charts/interactive-charts";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Panel,
  Select,
  StatusBadge,
} from "@/components/ui/primitives";
import { formatUtcDate, formatUtcDateTime, formatUtcTime } from "@/lib/format-date";
import { MIN_MONITOR_MINUTES } from "@/lib/monitoring/schedule";
import type {
  CompetitorRecord,
  MonitoringConfigRecord,
  MonitoringEventRecord,
  WebsiteRecord,
} from "@/lib/db/types";

export function MonitoringClient({
  initialConfigs,
  initialEvents,
  websites,
  competitors,
}: {
  initialConfigs: MonitoringConfigRecord[];
  initialEvents: MonitoringEventRecord[];
  websites: Array<Pick<WebsiteRecord, "id" | "name" | "url">>;
  competitors: CompetitorRecord[];
}) {
  const [configs, setConfigs] = useState<MonitoringConfigRecord[]>(initialConfigs);
  const [events, setEvents] = useState<MonitoringEventRecord[]>(initialEvents);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [targetType, setTargetType] = useState<"website" | "competitor">("website");
  const [targetId, setTargetId] = useState(websites[0]?.id ?? competitors[0]?.id ?? "");
  const [checkType, setCheckType] = useState<
    "uptime" | "ssl" | "content" | "performance" | "competitor" | "regression"
  >("uptime");
  const [frequencyMinutes, setFrequencyMinutes] = useState(60);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    const res = await fetch("/api/monitoring");
    if (!res.ok) return;
    const json = (await res.json()) as {
      configs?: MonitoringConfigRecord[];
      events?: MonitoringEventRecord[];
    };
    setConfigs(json.configs ?? []);
    setEvents(json.events ?? []);
  };

  const createMonitor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await apiWrite("/api/monitoring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        websiteId: targetType === "website" ? targetId : null,
        competitorId: targetType === "competitor" ? targetId : null,
        checkType,
        frequencyMinutes: Number(frequencyMinutes),
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Failed to create monitor");
      return;
    }
    setName("");
    setModalOpen(false);
    await reload();
  };

  const runCheckNow = async (id: string) => {
    setRunningId(id);
    setError(null);
    try {
      const res = await apiWrite(`/api/monitoring/${id}/run`, { method: "POST" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error ?? "Check failed");
      }
      await reload();
    } finally {
      setRunningId(null);
    }
  };

  const toggleEnabled = async (cfg: MonitoringConfigRecord) => {
    await apiWrite(`/api/monitoring/${cfg.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !cfg.enabled }),
    });
    await reload();
  };

  const deleteConfig = async (id: string) => {
    if (!window.confirm("Delete this monitor and its history?")) return;
    await apiWrite(`/api/monitoring/${id}`, { method: "DELETE" });
    await reload();
  };

  const targetOptions = targetType === "website" ? websites : competitors;
  const latencyPoints: ChartPoint[] = [...events]
    .slice(0, 24)
    .reverse()
    .filter((e) => e.response_ms !== null)
    .map((e) => ({
      label: formatUtcTime(e.checked_at),
      value: e.response_ms ?? 0,
      sublabel: e.status,
      tone:
        e.status === "down" || e.status === "error"
          ? "danger"
          : e.status === "degraded" || e.status === "changed"
            ? "warning"
            : "success",
    }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monitoring"
        description="Scheduled checks for downtime, slow responses, expiring certificates and content changes."
        actions={
          configs.length > 0 && (
            <Button
              onClick={() => {
                if (!targetId && websites[0]) setTargetId(websites[0].id);
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New monitor
            </Button>
          )
        }
      />

      {error && (
        <div className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      {latencyPoints.length > 0 && (
        <LatencyBarChart title="Check Response Latency & Status" points={latencyPoints} />
      )}

      {configs.length === 0 ? (
        <EmptyState
          title="Nothing is being watched yet"
          description={
            websites.length === 0 && competitors.length === 0
              ? "A monitor needs something to watch. Add a website first."
              : "Create a scheduled monitor for an existing website or competitor."
          }
          action={
            websites.length === 0 && competitors.length === 0 ? (
              <AppLink href="/app" className="font-medium text-[var(--accent)] underline">
                Add a website
              </AppLink>
            ) : (
              <Button
              onClick={() => {
                if (!targetId && websites[0]) setTargetId(websites[0].id);
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New monitor
            </Button>
            )
          }
        />
      ) : (
        <Panel>
          <div className="border-b border-[var(--border)] px-5 py-3 text-sm font-semibold">
            Monitors ({configs.length})
          </div>
          <div className="divide-y divide-[var(--border)]">
            {configs.map((cfg) => (
              <div
                key={cfg.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{cfg.name}</span>
                    <StatusBadge status={cfg.last_status ?? "pending"} />
                    <span className=" text-xs text-[var(--text-subtle)]">
                      {cfg.check_type} · every {cfg.frequency_minutes}m
                    </span>
                  </div>
                  <div className="mt-1 text-sm text-[var(--text-muted)]">
                    {cfg.last_response_ms !== null ? `Last latency: ${cfg.last_response_ms}ms · ` : ""}
                    {cfg.ssl_expires_at
                      ? `SSL expires: ${formatUtcDate(cfg.ssl_expires_at)} · `
                      : ""}
                    {cfg.last_checked_at
                      ? `Checked: ${formatUtcDateTime(cfg.last_checked_at)}`
                      : "Not checked yet"}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => runCheckNow(cfg.id)}
                    disabled={runningId === cfg.id}
                  >
                    <Play className="h-3 w-3" />
                    {runningId === cfg.id ? "Checking..." : "Run Check"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => toggleEnabled(cfg)}>
                    {cfg.enabled ? "Disable" : "Enable"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => deleteConfig(cfg.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-[var(--text-subtle)]" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {events.length > 0 && (
        <Panel>
          <div className="border-b border-[var(--border)] px-5 py-3 text-sm font-semibold">
            Recent Monitoring Events
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">HTTP</th>
                  <th className="px-4 py-2.5">Latency</th>
                  <th className="px-4 py-2.5">SSL Days</th>
                  <th className="px-4 py-2.5">Detail</th>
                  <th className="px-4 py-2.5">Checked At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {events.slice(0, 30).map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={ev.status} />
                    </td>
                    <td className="px-4 py-2.5">{ev.http_status ?? "—"}</td>
                    <td className="px-4 py-2.5">
                      {ev.response_ms !== null ? `${ev.response_ms}ms` : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {ev.ssl_days_remaining !== null ? `${ev.ssl_days_remaining}d` : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--text-muted)]">
                      {ev.error_message ||
                        (ev.content_changed
                          ? "Normalized content changed"
                          : ev.regression_detected
                            ? "Performance regression"
                            : "OK")}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--text-subtle)]">
                      {formatUtcDateTime(ev.checked_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Facts
        items={[
          { title: "Uptime", text: "Whether the page answers, and with which status." },
          { title: "Certificate", text: "How long until the SSL certificate expires." },
          { title: "Content", text: "Whether the page's content has changed." },
          { title: "Speed", text: "How long the page takes to respond." },
        ]}
      />

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Configure Monitor"
        description="Checks run on schedule, or right away when you ask."
      >
        <form onSubmit={createMonitor} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">
              Monitor Name
            </label>
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Production Homepage Uptime & SSL"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium">
                Target Kind
              </label>
              <Select
                value={targetType}
                onChange={(e) => {
                  const next = e.target.value as "website" | "competitor";
                  setTargetType(next);
                  const first = next === "website" ? websites[0]?.id : competitors[0]?.id;
                  setTargetId(first ?? "");
                }}
              >
                <option value="website">Website</option>
                <option value="competitor">Competitor</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">
                Check Type
              </label>
              <Select
                value={checkType}
                onChange={(e) => setCheckType(e.target.value as typeof checkType)}
              >
                <option value="uptime">Uptime & HTTP Status</option>
                <option value="ssl">SSL Certificate Expiry</option>
                <option value="content">Content Change</option>
                <option value="performance">Response Performance</option>
                <option value="competitor">Competitor Snapshot</option>
                <option value="regression">Suite Regression Run</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Target</label>
            <Select required value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              {targetOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.url})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">
              Interval (minutes, at least {MIN_MONITOR_MINUTES})
            </label>
            <Input
              type="number"
              min={MIN_MONITOR_MINUTES}
              max={10080}
              value={frequencyMinutes}
              onChange={(e) => setFrequencyMinutes(Number(e.target.value))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Monitor</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
