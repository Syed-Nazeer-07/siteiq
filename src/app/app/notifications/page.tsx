"use client";

import React, { useEffect, useState } from "react";
import { Bell, CheckCheck, Mail } from "lucide-react";
import { Button, EmptyState, Panel, StatusBadge } from "@/components/ui/primitives";
import type { NotificationRecord } from "@/lib/db/types";

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(false);

  const loadNotifications = async () => {
    const res = await fetch("/api/notifications");
    if (!res.ok) return;
    const json = (await res.json()) as {
      notifications?: NotificationRecord[];
      emailConfigured?: boolean;
    };
    setNotifications(json.notifications ?? []);
    setEmailConfigured(Boolean(json.emailConfigured));
  };

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          json: {
            notifications?: NotificationRecord[];
            emailConfigured?: boolean;
          } | null
        ) => {
          if (!json) return;
          setNotifications(json.notifications ?? []);
          setEmailConfigured(Boolean(json.emailConfigured));
        }
      )
      .catch(() => {});
  }, []);

  const markRead = async (id: string, isRead: boolean) => {
    await fetch(`/api/notifications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isRead }),
    });
    await loadNotifications();
  };

  const markAllRead = async () => {
    await fetch("/api/notifications", { method: "POST" });
    await loadNotifications();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Notifications</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Alerts from downtime incidents, SSL thresholds, test regressions, and competitor updates.
          </p>
        </div>
        {notifications.some((n) => !n.is_read) && (
          <Button size="sm" variant="secondary" onClick={markAllRead}>
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </Button>
        )}
      </div>

      <Panel className="flex items-center justify-between px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-[var(--text-muted)]">
          <Mail className="h-4 w-4 text-[var(--accent)]" />
          <span>
            Email Delivery:{" "}
            <strong className="text-[var(--text)]">
              {emailConfigured ? "Configured (SMTP / Resend active)" : "In-App Only (Set RESEND_API_KEY or SMTP_* to enable email)"}
            </strong>
          </span>
        </div>
      </Panel>

      {notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="Inbox is clear"
          description="Alerts appear here whenever monitors fail, regressions occur, or competitors update key pages."
        />
      ) : (
        <Panel className="divide-y divide-[var(--border)]">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-4 px-5 py-3.5 ${
                !n.is_read ? "bg-[var(--accent-soft)]/40" : ""
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <StatusBadge status={n.severity} />
                  <span className="text-sm font-medium">{n.title}</span>
                  {!n.is_read && (
                    <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                  )}
                </div>
                <p className="text-xs text-[var(--text-muted)]">{n.message}</p>
                <div className="font-mono text-[11px] text-[var(--text-subtle)]">
                  {new Date(n.created_at).toLocaleString()}
                  {n.email_sent ? " · Email dispatched" : ""}
                </div>
              </div>

              <Button
                size="sm"
                variant="ghost"
                onClick={() => markRead(n.id, !n.is_read)}
              >
                {n.is_read ? "Mark Unread" : "Mark Read"}
              </Button>
            </div>
          ))}
        </Panel>
      )}
    </div>
  );
}
