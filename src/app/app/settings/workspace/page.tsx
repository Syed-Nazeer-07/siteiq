"use client";

import React, { useEffect, useState } from "react";
import { Button, Input, Panel, StatusBadge } from "@/components/ui/primitives";
import { formatUtcDateTime } from "@/lib/format-date";
import type {
  AuditLogRecord,
  UsageQuotaRecord,
  WorkspaceMemberRecord,
  WorkspaceRecord,
} from "@/lib/db/types";

interface WorkspaceBundle {
  activeWorkspace: WorkspaceRecord | null;
  members: WorkspaceMemberRecord[];
  quota: UsageQuotaRecord | null;
  auditLogs: AuditLogRecord[];
}

interface HealthBundle {
  databaseMode: string;
  authMode: string;
  storageMode: string;
  rateLimiterBackend: string;
  aiProvider: string;
  browserProvider: string;
  emailConfigured: boolean;
  googleOAuthEnabled: boolean;
  secureSecretsConfigured: boolean;
  workerOnline: boolean;
}

export default function WorkspaceSettingsPage() {
  const [bundle, setBundle] = useState<WorkspaceBundle | null>(null);
  const [health, setHealth] = useState<HealthBundle | null>(null);
  const [name, setName] = useState("");
  const [retentionDays, setRetentionDays] = useState(90);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetch("/api/workspaces"), fetch("/api/health")])
      .then(async ([wRes, hRes]) => {
        const wJson = (await wRes.json()) as WorkspaceBundle;
        const hJson = (await hRes.json()) as HealthBundle;
        setBundle(wJson);
        setHealth(hJson);
        if (wJson.activeWorkspace) {
          setName(wJson.activeWorkspace.name);
          setRetentionDays(wJson.activeWorkspace.retention_days);
        }
      })
      .catch(() => {});
  }, []);

  const saveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle?.activeWorkspace) return;
    setSavedMsg(null);
    const res = await fetch("/api/workspaces", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: bundle.activeWorkspace.id,
        name,
        retentionDays: Number(retentionDays),
      }),
    });
    if (res.ok) setSavedMsg("Workspace settings saved.");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Workspace Settings</h1>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Manage workspace profile, retention policies, members, monthly quotas, and audit logs.
        </p>
      </div>

      {savedMsg && (
        <div className="rounded-md border border-emerald-500/30 bg-[var(--success-soft)] px-4 py-2 text-xs text-[var(--success)]">
          {savedMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="p-5">
          <h2 className="text-sm font-semibold">General & Retention</h2>
          <form onSubmit={saveWorkspace} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                Workspace Name
              </label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
                Artifact Retention (days)
              </label>
              <Input
                type="number"
                min={7}
                max={365}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
              />
            </div>
            <Button type="submit">Save Workspace</Button>
          </form>
        </Panel>

        <Panel className="p-5">
          <h2 className="text-sm font-semibold">Infrastructure & Monthly Quotas</h2>
          {bundle?.quota && (
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded border border-[var(--border)] p-3">
                <div className="text-[var(--text-muted)]">Test Runs ({bundle.quota.period_key})</div>
                <div className="mt-1 font-mono text-sm font-semibold">
                  {bundle.quota.runs_used} / {bundle.quota.runs_limit}
                </div>
              </div>
              <div className="rounded border border-[var(--border)] p-3">
                <div className="text-[var(--text-muted)]">Competitor Snapshots</div>
                <div className="mt-1 font-mono text-sm font-semibold">
                  {bundle.quota.snapshots_used} / {bundle.quota.snapshots_limit}
                </div>
              </div>
              <div className="rounded border border-[var(--border)] p-3">
                <div className="text-[var(--text-muted)]">Reports Generated</div>
                <div className="mt-1 font-mono text-sm font-semibold">
                  {bundle.quota.reports_used} / {bundle.quota.reports_limit}
                </div>
              </div>
              <div className="rounded border border-[var(--border)] p-3">
                <div className="text-[var(--text-muted)]">Monitor Limit</div>
                <div className="mt-1 font-mono text-sm font-semibold">
                  {bundle.quota.monitors_limit} configs
                </div>
              </div>
            </div>
          )}

          {health && (
            <div className="mt-4 space-y-1.5 border-t border-[var(--border)] pt-3 font-mono text-[11px] text-[var(--text-muted)]">
              <div>
                Database: {health.databaseMode} · Storage: {health.storageMode} · Rate Limiter:{" "}
                {health.rateLimiterBackend}
              </div>
              <div>
                Auth: {health.authMode} · Google OAuth:{" "}
                {health.googleOAuthEnabled ? "Enabled" : "Requires Supabase"} · Secrets:{" "}
                {health.secureSecretsConfigured ? "Production Hardened" : "Local Dev"}
              </div>
              <div>
                AI Engine: {health.aiProvider} · Browser: {health.browserProvider} · Worker:{" "}
                {health.workerOnline ? "Online" : "Offline"}
              </div>
              {!health.workerOnline && (
                <div className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] p-2.5 text-[11px] text-[var(--text-muted)]">
                  Start the cloud-connected Playwright worker locally via{" "}
                  <code className="font-semibold text-[var(--text)]">npm run worker</code> (auto-loads{" "}
                  <code>.env.local</code>) or trigger the GitHub Actions worker drain workflow.
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>

      {/* Members */}
      <Panel>
        <div className="border-b border-[var(--border)] px-5 py-3 text-sm font-semibold">
          Workspace Members ({bundle?.members.length ?? 0})
        </div>
        <div className="divide-y divide-[var(--border)]">
          {(bundle?.members ?? []).map((m) => (
            <div key={m.id} className="flex items-center justify-between px-5 py-3 text-xs">
              <div>
                <div className="font-medium">{m.user_name || m.user_id}</div>
                <div className="text-[var(--text-subtle)]">{m.user_email}</div>
              </div>
              <StatusBadge status={m.role} />
            </div>
          ))}
        </div>
      </Panel>

      {/* Audit Logs */}
      <Panel>
        <div className="border-b border-[var(--border)] px-5 py-3 text-sm font-semibold">
          Security Audit Log
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[11px] text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Resource</th>
                <th className="px-4 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {(bundle?.auditLogs ?? []).map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2 font-mono">{log.action}</td>
                  <td className="px-4 py-2 font-mono text-[var(--text-muted)]">
                    {log.resource_type} {log.resource_id ? `(${log.resource_id.slice(0, 8)})` : ""}
                  </td>
                  <td className="px-4 py-2 font-mono text-[11px] text-[var(--text-subtle)]">
                    {formatUtcDateTime(log.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
