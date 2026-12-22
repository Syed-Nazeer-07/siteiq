"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  ChevronDown,
  FileBarChart2,
  FolderKanban,
  GitCompare,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Play,
  Radio,
  Settings,
  Sun,
  UserCog,
  X,
} from "lucide-react";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { useTheme } from "@/components/theme-provider";
import type { WorkspaceRecord, WorkspaceRole } from "@/lib/db/types";

interface ShellProps {
  user: { id: string; name: string; email: string };
  workspaces: Array<WorkspaceRecord & { role: WorkspaceRole }>;
  activeWorkspace: WorkspaceRecord & { role: WorkspaceRole };
  children: React.ReactNode;
}

const NAV_LINKS = [
  { href: "/app", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/app/projects", label: "Projects", icon: FolderKanban },
  { href: "/app/testing", label: "Website Testing", icon: Play },
  { href: "/app/live", label: "Live Execution", icon: Radio },
  { href: "/app/competitors", label: "Competitor Intel", icon: GitCompare },
  { href: "/app/monitoring", label: "Monitoring", icon: Activity },
  { href: "/app/history", label: "Test History", icon: History },
  { href: "/app/reports", label: "Reports", icon: FileBarChart2 },
  { href: "/app/notifications", label: "Notifications", icon: Bell },
  { href: "/app/settings/workspace", label: "Workspace Settings", icon: Settings },
  { href: "/app/settings/account", label: "Account Settings", icon: UserCog },
];

export function AppShell({
  user,
  workspaces,
  activeWorkspace,
  children,
}: ShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [wsOpen, setWsOpen] = useState(false);
  const [workerOnline, setWorkerOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await fetch("/api/health");
        if (!res.ok) return;
        const data = (await res.json()) as { workerOnline?: boolean };
        if (active) setWorkerOnline(Boolean(data.workerOnline));
      } catch {
        if (active) setWorkerOnline(false);
      }
    };
    void check();
    const t = setInterval(check, 15000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);

  const handleSwitchWorkspace = async (workspaceId: string) => {
    setWsOpen(false);
    await fetch("/api/workspaces/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId }),
    });
    router.refresh();
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/auth");
    router.refresh();
  };

  const isActiveLink = (href: string, exact?: boolean) => {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(href + "/");
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[var(--surface)] px-3 py-4">
      <div>
        <div className="flex items-center justify-between px-2 pb-4">
          <Link href="/app">
            <SiteIQLogo />
          </Link>
          <button
            type="button"
            className="rounded p-1 text-[var(--text-muted)] lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Workspace Switcher */}
        <div className="relative mb-4">
          <button
            type="button"
            onClick={() => setWsOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-2 text-left text-xs hover:bg-[var(--surface-muted)]"
          >
            <div className="min-w-0">
              <div className="truncate font-medium text-[var(--text)]">
                {activeWorkspace.name}
              </div>
              <div className="font-mono text-[10px] uppercase text-[var(--text-subtle)]">
                {activeWorkspace.role} · {activeWorkspace.plan}
              </div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          </button>
          {wsOpen && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1 rounded-md border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg">
              {workspaces.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => handleSwitchWorkspace(w.id)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-xs ${
                    w.id === activeWorkspace.id
                      ? "bg-[var(--accent-soft)] font-medium text-[var(--accent)]"
                      : "text-[var(--text)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <span className="truncate">{w.name}</span>
                  <span className="font-mono text-[10px]">{w.role}</span>
                </button>
              ))}
              <Link
                href="/onboarding"
                onClick={() => setWsOpen(false)}
                className="mt-1 block border-t border-[var(--border)] px-2 py-1.5 text-[11px] font-medium text-[var(--accent)] hover:underline"
              >
                + New Workspace
              </Link>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="space-y-0.5" aria-label="Workspace sections">
          {NAV_LINKS.map((item) => {
            const active = isActiveLink(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[var(--surface-muted)] text-[var(--text)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]"
                }`}
              >
                <item.icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-[var(--accent)]" : "text-[var(--text-subtle)]"
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Account Profile Menu + Logout near user profile */}
      <div className="relative border-t border-[var(--border)] pt-3">
        <button
          type="button"
          onClick={() => setAccountOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left hover:bg-[var(--surface-muted)]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] font-mono text-xs font-semibold">
              {user.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-[var(--text)]">{user.name}</div>
              <div className="truncate text-[11px] text-[var(--text-subtle)]">{user.email}</div>
            </div>
          </div>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
        </button>

        {accountOpen && (
          <div className="absolute bottom-full left-0 right-0 z-30 mb-1 rounded-md border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg">
            <Link
              href="/app/settings/account"
              onClick={() => setAccountOpen(false)}
              className="flex items-center gap-2 rounded px-2.5 py-1.5 text-xs text-[var(--text)] hover:bg-[var(--surface-muted)]"
            >
              <UserCog className="h-3.5 w-3.5" />
              Account Settings
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-xs text-[var(--danger)] hover:bg-[var(--danger-soft)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-[var(--border)] lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 border-r border-[var(--border)] bg-[var(--surface)]">
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[var(--border)] bg-[var(--bg)]/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md border border-[var(--border)] p-1.5 text-[var(--text-muted)] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {activeWorkspace.name}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-[11px]"
              title="Standalone Playwright worker status"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  workerOnline
                    ? "bg-emerald-500"
                    : workerOnline === false
                      ? "bg-amber-500"
                      : "bg-slate-400"
                }`}
              />
              <span className="text-[var(--text-muted)]">
                {workerOnline ? "Worker Online" : workerOnline === false ? "Worker Offline" : "Checking"}
              </span>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] px-2.5 text-xs text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
              title="Sign Out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1640px] flex-1 overflow-x-hidden p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
