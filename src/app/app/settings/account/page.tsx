"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { Button, Input, Panel } from "@/components/ui/primitives";

export default function AccountSettingsPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d: { user?: { name: string; email: string } }) => {
        if (d.user) {
          setName(d.user.name);
          setEmail(d.user.email);
        }
      })
      .catch(() => {});
  }, []);

  const updateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        newPassword: newPassword.trim() ? newPassword : undefined,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Failed to update account");
      return;
    }
    setNewPassword("");
    setMessage("Account updated.");
    router.refresh();
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/auth");
    router.refresh();
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Account Settings</h1>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Manage your profile, password, appearance theme, and active session.
        </p>
      </div>

      {message && (
        <div className="rounded-[10px] border border-[var(--success)]/30 bg-[var(--success-soft)] px-4 py-2 text-xs text-[var(--success)]">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-[10px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      <Panel className="p-5">
        <form onSubmit={updateProfile} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Email</label>
            <Input value={email} disabled />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              Display Name
            </label>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              New Password <span className="text-[var(--text-subtle)]">(leave blank to keep current)</span>
            </label>
            <Input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
            />
          </div>
          <Button type="submit">Save Profile</Button>
        </form>
      </Panel>

      <Panel className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <div className="text-sm font-semibold">Theme Preference</div>
          <div className="text-xs text-[var(--text-muted)]">
            Switch between light and dark interface themes.
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant={theme === "light" ? "primary" : "secondary"}
            onClick={() => setTheme("light")}
          >
            Light
          </Button>
          <Button
            type="button"
            size="sm"
            variant={theme === "dark" ? "primary" : "secondary"}
            onClick={() => setTheme("dark")}
          >
            Dark
          </Button>
        </div>
      </Panel>

      <Panel className="flex items-center justify-between p-5">
        <div>
          <div className="text-sm font-semibold">Session Control</div>
          <div className="text-xs text-[var(--text-muted)]">
            Terminate your current browser session on this device.
          </div>
        </div>
        <Button type="button" variant="danger" onClick={handleLogout}>
          <LogOut className="h-4 w-4" />
          Sign Out
        </Button>
      </Panel>
    </div>
  );
}
