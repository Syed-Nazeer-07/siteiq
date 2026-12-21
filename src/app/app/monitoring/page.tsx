"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, Play, Plus, Trash2 } from "lucide-react";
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
  CompetitorRecord,
  MonitoringConfigRecord,
  MonitoringEventRecord,
  WebsiteRecord,
} from "@/lib/db/types";

export default function MonitoringPage() {
  const [configs, setConfigs] = useState<MonitoringConfigRecord[]>([]);
  const [events, setEvents] = useState<MonitoringEventRecord[]>([]);
  const [websites, setWebsites] = useState<WebsiteRecord[]>([]);
  const [competitors, setCompetitors] = useState<CompetitorRecord[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [targetType, setTargetType] = useState<"website" | "competitor">("website");
  const [targetId, setTargetId] = useState("");
  const [checkType, setCheckType] = useState<
    "uptime" | "ssl" | "content" | "performance" | "competitor" | "regression"
  >("uptime");
  const [frequencyMinutes, setFrequencyMinutes] = useState(60);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [mRes, wRes, cRes] = await Promise.all([
      fetch("/api/monitoring"),
      fetch("/api/websites"),
      fetch("/api/competitors"),
    ]);
    const mJson = (await mRes.json()) as {
      configs?: MonitoringConfigRecord[];
      events?: MonitoringEventRecord[];
    };
    const wJson = (await wRes.json()) as { websites?: WebsiteRecord[] };
    const cJson = (await cRes.json()) as { competitors?: CompetitorRecord[] };
    setConfigs(mJson.configs ?? []);
    setEvents(mJson.events ?? []);
    setWebsites(wJson.websites ?? []);
    setCompetitors(cJson.competitors ?? []);
  }, []);

  useEffect(() => {
    Promise.all([fetch("/api/monitoring"), fetch("/api/websites"), fetch("/api/competitors")])
      .then(async ([mRes, wRes, cRes]) => {
        const mJson = (await mRes.json()) as {
          configs?: MonitoringConfigRecord[];
          events?: MonitoringEventRecord[];
        };
        const wJson = (await wRes.json()) as { websites?: WebsiteRecord[] };
        const cJson = (await cRes.json()) as { competitors?: CompetitorRecord[] };
        setConfigs(mJson.configs ?? []);
        setEvents(mJson.events ?? []);
        setWebsites(wJson.websites ?? []);
        setCompetitors(cJson.competitors ?? []);
      })
      .catch(() => {});
  }, []);

  const createMonitor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/monitoring", {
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
    await loadAll();
  };

  const runCheckNow = async (id: string) => {
    setRunningId(id);
    setError(null);
    try {
      const res = await fetch(`/api/monitoring/${id}/run`, { method: "POST" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error ?? "Check failed");
      }
      await loadAll();
    } finally {
      setRunningId(null);
    }
  };

  const toggleEnabled = async (cfg: MonitoringConfigRecord) => {
    await fetch(`/api/monitoring/${cfg.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !cfg.enabled }),
    });
    await loadAll();
  };

  const deleteConfig = async (id: string) => {
    await fetch(`/api/monitoring/${id}`, { method: "DELETE" });
    await loadAll();
  };

  const targetOptions = targetType === "website" ? websites : competitors;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Website Monitoring</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Scheduled checks for uptime, HTTP status, response time, TLS/SSL expiration, content changes, and test regressions.
          </p>
        </div>
        <Button
          onClick={() => {
            if (!targetId && websites[0]) setTargetId(websites[0].id);
            setModalOpen(true);
          }}
          disabled={websites.length === 0 && competitors.length === 0}
        >
          <Plus className="h-4 w-4" />
          New Monitor
        </Button>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      {configs.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title="No monitors configured"
          description="Create a scheduled monitor for an existing website or competitor."
        />
      ) : (
        <Panel>
          <div className="border-b border-[var(--border)] px-5 py-3 text-sm font-semibold">
            Configured Monitors ({configs.length})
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
                    <span className="font-mono text-[11px] uppercase text-[var(--text-subtle)]">
                      {cfg.check_type} · every {cfg.frequency_minutes}m
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                    {cfg.last_response_ms !== null ? `Last latency: ${cfg.last_response_ms}ms · ` : ""}
                    {cfg.ssl_expires_at
                      ? `SSL expires: ${new Date(cfg.ssl_expires_at).toLocaleDateString()} · `
                      : ""}
                    {cfg.last_checked_at
                      ? `Checked: ${new Date(cfg.last_checked_at).toLocaleString()}`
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
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => toggleEnabled(cfg)}
                  >
                    {cfg.enabled ? "Disable" : "Enable"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteConfig(cfg.id)}
                  >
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
              <thead className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[11px] text-[var(--text-muted)]">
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
                    <td className="px-4 py-2.5 font-mono">{ev.http_status ?? "—"}</td>
                    <td className="px-4 py-2.5 font-mono">
                      {ev.response_ms !== null ? `${ev.response_ms}ms` : "—"}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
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
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-subtle)]">
                      {new Date(ev.checked_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Configure Monitor"
        description="Checks run automatically via the background worker or immediately on demand."
      >
        <form onSubmit={createMonitor} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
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
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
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
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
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
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Target</label>
            <Select
              required
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
            >
              {targetOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.url})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              Interval (minutes, min 5)
            </label>
            <Input
              type="number"
              min={5}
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
