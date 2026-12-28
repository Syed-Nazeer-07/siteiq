"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  ChevronDown,
  FileBarChart2,
  FolderKanban,
  GitCompare,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Play,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { RunDock } from "@/components/live/run-dock";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { useTheme } from "@/components/theme-provider";
import { enter } from "@/lib/enter";
import type { WorkspaceRecord, WorkspaceRole } from "@/lib/db/types";

interface ShellProps {
  user: { id: string; name: string; email: string };
  workspaces: Array<WorkspaceRecord & { role: WorkspaceRole }>;
  activeWorkspace: WorkspaceRecord & { role: WorkspaceRole };
  children: React.ReactNode;
}

interface Section {
  href: string;
  label: string;
  icon: typeof Bell;
  /** Paths that belong to this section besides `href` itself. */
  also?: string[];
  tabs?: Array<{ href: string; label: string }>;
}

const SECTIONS: Section[] = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/projects", label: "Websites", icon: FolderKanban },
  {
    href: "/app/testing",
    label: "Testing",
    icon: Play,
    also: ["/app/history", "/app/live"],
    tabs: [
      { href: "/app/testing", label: "New test" },
      { href: "/app/history", label: "Runs" },
    ],
  },
  { href: "/app/monitoring", label: "Monitoring", icon: Activity },
  { href: "/app/competitors", label: "Competitors", icon: GitCompare },
  { href: "/app/reports", label: "Reports", icon: FileBarChart2 },
  {
    href: "/app/settings/workspace",
    label: "Settings",
    icon: Settings,
    also: ["/app/settings"],
    tabs: [
      { href: "/app/settings/workspace", label: "Workspace" },
      { href: "/app/settings/account", label: "Your account" },
    ],
  },
];

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");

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
  const [wsOpen, setWsOpen] = useState(false);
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
    enter("/auth");
  };

  const isCurrent = (s: Section) =>
    s.href === "/app" ? pathname === "/app" : [s.href, ...(s.also ?? [])].some((h) => under(pathname, h));
  const section = SECTIONS.find(isCurrent);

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
            className="flex w-full items-center justify-between rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-2 text-left text-xs hover:bg-[var(--surface-muted)]"
          >
            <div className="min-w-0">
              <div className="truncate font-medium text-[var(--text)]">
                {activeWorkspace.name}
              </div>
              <div className="text-xs capitalize text-[var(--text-subtle)]">
                {activeWorkspace.role}
              </div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          </button>
          {wsOpen && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg">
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
                  <span className="font-mono text-xs">{w.role}</span>
                </button>
              ))}
              <Link
                href="/onboarding"
                onClick={() => setWsOpen(false)}
                className="mt-1 block border-t border-[var(--border)] px-2 py-1.5 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                + New Workspace
              </Link>
            </div>
          )}
        </div>

        <nav className="space-y-1" aria-label="Main">
          {SECTIONS.map((item) => {
            const active = item === section;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-[3px] px-3 py-2.5 text-sm ${
                  active
                    ? "bg-[var(--accent)] font-bold text-[var(--on-accent)]"
                    : "font-medium text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                }`}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-2 border-t border-[var(--border)] pt-3">
        <div className="min-w-0 flex-1 px-1">
          <div className="truncate text-sm font-semibold">{user.name}</div>
          <div className="truncate text-xs text-[var(--text-subtle)]">{user.email}</div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-[3px] p-2 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)]"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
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
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-[var(--border)] bg-[var(--bg)] px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-[3px] border border-[var(--border)] p-2 text-[var(--text-muted)] lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-4 w-4" />
          </button>
          {section?.tabs ? (
            <nav className="flex h-full min-w-0 gap-1" aria-label={section.label}>
              {section.tabs.map((tab) => {
                const active = under(pathname, tab.href);
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center whitespace-nowrap border-b-[3px] px-3 pt-[3px] text-sm font-bold ${
                      active
                        ? "border-[var(--accent)] text-[var(--text)]"
                        : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {tab.label}
                  </Link>
                );
              })}
            </nav>
          ) : (
            <span className="truncate text-sm font-bold">{section?.label ?? "Alerts"}</span>
          )}

          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/app/notifications"
              className={`flex h-9 w-9 items-center justify-center rounded-[3px] border hover:bg-[var(--surface-muted)] ${
                under(pathname, "/app/notifications")
                  ? "border-[var(--accent)] text-[var(--accent)]"
                  : "border-[var(--border)] text-[var(--text-muted)]"
              }`}
              aria-label="Alerts"
              title="Alerts"
            >
              <Bell className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-[3px] border border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
              aria-label="Toggle theme"
              title="Toggle theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1640px] flex-1 overflow-x-hidden p-4 sm:p-6 lg:p-8">{children}</main>
      </div>

      <RunDock key={activeWorkspace.id} />
    </div>
  );
}
