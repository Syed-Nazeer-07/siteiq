"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Panel } from "@/components/ui/primitives";

export default function AccountSettingsPage() {
  const router = useRouter();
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

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="display text-3xl">Your account</h1>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Your name and password.
        </p>
      </div>

      {message && (
        <div className="rounded-[4px] border border-[var(--success)]/30 bg-[var(--success-soft)] px-4 py-2 text-xs text-[var(--success)]">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-[4px] border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2 text-xs text-[var(--danger)]">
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
          <Button type="submit">Save changes</Button>
        </form>
      </Panel>

    </div>
  );
}
