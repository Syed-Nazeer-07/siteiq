"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Menu, Moon, Sun, X } from "lucide-react";
import { RunDock } from "@/components/live/run-dock";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { useTheme } from "@/components/theme-provider";
import { AppLink } from "@/components/ui/app-link";
import { DATA_CHANGED } from "@/lib/api-write";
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
  /** Paths that belong to this section besides `href` itself. */
  also?: string[];
  tabs?: Array<{ href: string; label: string }>;
}

const SECTIONS: Section[] = [
  { href: "/app", label: "Home" },
  { href: "/app/projects", label: "Websites" },
  {
    href: "/app/testing",
    label: "Tests",
    also: ["/app/history", "/app/live"],
    tabs: [
      { href: "/app/testing", label: "New test" },
      { href: "/app/history", label: "Past tests" },
    ],
  },
  { href: "/app/monitoring", label: "Monitoring" },
  { href: "/app/competitors", label: "Competitors" },
  { href: "/app/reports", label: "Reports" },
];

/** Reached from the account menu, so it takes no room in the bar. */
const SETTINGS: Section = {
  href: "/app/settings/workspace",
  label: "Settings",
  also: ["/app/settings"],
  tabs: [
    { href: "/app/settings/workspace", label: "Workspace" },
    { href: "/app/settings/account", label: "Your account" },
  ],
};

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");

const ICON_BUTTON = "flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-white/75 hover:bg-white/10 hover:text-white";
const MENU_ITEM = "block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-[var(--surface-muted)]";

export function AppShell({ user, workspaces, activeWorkspace, children }: ShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  // A menu stays up until the page it leads to arrives, so its link can show it was clicked.
  const [opened, setOpened] = useState<{ menu: "menu" | "account"; at: string } | null>(null);
  if (opened && opened.at !== pathname) setOpened(null);
  const open = opened?.menu ?? null;
  const close = () => setOpened(null);
  const toggle = (menu: "menu" | "account") => setOpened(open === menu ? null : { menu, at: pathname });
  const closeIfHere = (href: string) => () => href === pathname && close();

  useEffect(() => {
    const drop = () => router.refresh();
    window.addEventListener(DATA_CHANGED, drop);
    return () => window.removeEventListener(DATA_CHANGED, drop);
  }, [router]);

  const switchWorkspace = async (workspaceId: string) => {
    close();
    await fetch("/api/workspaces/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId }),
    });
    router.refresh();
  };

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    enter("/auth");
  };

  const isCurrent = (s: Section) =>
    s.href === "/app" ? pathname === "/app" : [s.href, ...(s.also ?? [])].some((h) => under(pathname, h));
  const section = [...SECTIONS, SETTINGS].find(isCurrent);
  // The live browser needs all the width it can get.
  const width = under(pathname, "/app/live") ? "max-w-[100rem]" : "max-w-[86rem]";

  const link = (item: Section, inHeader: boolean) => {
    const on = item === section;
    const style = inHeader
      ? `flex h-full items-center border-b-4 px-3 pt-1 text-sm font-semibold has-data-pending:border-[var(--highlight)] has-data-pending:text-white ${on ? "border-[var(--highlight)] text-white" : "border-transparent text-white/70 hover:text-white"}`
      : `rounded-md px-3 py-2.5 text-sm font-semibold ${on ? "bg-[var(--highlight)] text-[#0c2226]" : "text-white/80 hover:bg-white/10"}`;
    return (
      <AppLink key={item.href} href={item.href} onClick={closeIfHere(item.href)} aria-current={on ? "page" : undefined} className={style}>
        {item.label}
      </AppLink>
    );
  };

  return (
    <div className="app-ui" onKeyDown={(e) => e.key === "Escape" && close()}>
      <header className="sticky top-0 z-30 bg-[var(--head)] text-white">
        <div className={`mx-auto flex h-16 items-center gap-2 px-4 sm:px-6 ${width}`}>
          <AppLink href="/app" className="mr-4">
            <SiteIQLogo size={26} onDark />
          </AppLink>
          <nav className="hidden h-full items-stretch gap-1 md:flex" aria-label="Main">
            {SECTIONS.map((item) => link(item, true))}
          </nav>

          <div className="ml-auto flex items-center gap-1">
            <AppLink href="/app/notifications" className={ICON_BUTTON} aria-label="Alerts" title="Alerts">
              <Bell className="h-4 w-4" />
            </AppLink>
            <button type="button" onClick={toggleTheme} className={ICON_BUTTON} aria-label="Toggle theme" title="Toggle theme">
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => toggle("account")}
              aria-expanded={open === "account"}
              aria-label="Account"
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--highlight)] text-sm font-extrabold text-[#0c2226]"
            >
              {(user.name || user.email).charAt(0).toUpperCase()}
            </button>
            <button
              type="button"
              onClick={() => toggle("menu")}
              aria-expanded={open === "menu"}
              aria-label={open === "menu" ? "Close navigation" : "Open menu"}
              className={`${ICON_BUTTON} md:hidden`}
            >
              {open === "menu" ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {open === "menu" && (
          <nav className="grid gap-1 border-t border-white/15 p-3 md:hidden" aria-label="Main">
            {SECTIONS.map((item) => link(item, false))}
          </nav>
        )}

        {open === "account" && (
          <>
            <div className="fixed inset-0 top-16" onClick={close} aria-hidden="true" />
            <div className="absolute right-3 top-full mt-1 w-64 rounded-xl border-2 border-[var(--rule)] bg-[var(--surface)] p-1.5 text-[var(--text)] shadow-xl">
              <div className="px-3 py-2">
                <div className="truncate text-sm font-semibold">{user.name}</div>
                <div className="truncate text-xs text-[var(--text-subtle)]">{user.email}</div>
              </div>
              <div className="border-t border-[var(--border)] py-1">
                {workspaces.map((w) => (
                  <button key={w.id} type="button" onClick={() => switchWorkspace(w.id)} className={MENU_ITEM}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate">{w.name}</span>
                      {w.id === activeWorkspace.id && <span className="text-xs text-[var(--accent)]">Current</span>}
                    </span>
                  </button>
                ))}
                <AppLink href="/onboarding?new=1" onClick={close} className={MENU_ITEM}>
                  New workspace
                </AppLink>
              </div>
              <div className="border-t border-[var(--border)] pt-1">
                <AppLink href={SETTINGS.href} onClick={closeIfHere(SETTINGS.href)} className={MENU_ITEM}>
                  Settings
                </AppLink>
                <button type="button" onClick={signOut} className={MENU_ITEM}>
                  Sign out
                </button>
              </div>
            </div>
          </>
        )}
      </header>

      <main className={`mx-auto w-full overflow-x-hidden px-4 py-6 sm:px-6 sm:py-8 ${width}`}>
        {section?.tabs && !under(pathname, "/app/live") && (
          <nav className="mb-6 flex gap-2" aria-label={section.label}>
            {section.tabs.map((tab) => {
              const active = under(pathname, tab.href);
              return (
                <AppLink
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-md border-2 border-[var(--rule)] px-4 py-1.5 text-sm font-bold has-data-pending:underline ${
                    active ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  {tab.label}
                </AppLink>
              );
            })}
          </nav>
        )}
        {children}
      </main>

      <RunDock key={activeWorkspace.id} />
    </div>
  );
}
