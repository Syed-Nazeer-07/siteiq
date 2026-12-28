"use client";

import React, { useState } from "react";
import { appFont } from "@/lib/app-font";
import { enter } from "@/lib/enter";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { Button, Input } from "@/components/ui/primitives";

export function OnboardingWizard() {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await fetch("/api/workspaces", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }).catch(() => null);
    if (res?.ok) {
      enter("/app");
      return;
    }
    const data = (await res?.json().catch(() => null)) as { error?: string } | null;
    setError(data?.error ?? "Could not create the workspace. Try again.");
    setBusy(false);
  };

  return (
    <div className={`${appFont.variable} app-ui`}>
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-5">
        <SiteIQLogo />
        <form onSubmit={submit} className="space-y-4">
        <h1 className="text-2xl font-semibold">Name your workspace</h1>
        <p className="text-sm text-[var(--text-muted)]">Your websites and results are kept in it. A team or company name works.</p>
        <label className="block text-sm font-medium">
          Workspace name
          <Input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" />
        </label>
        {error && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? "Creating" : "Continue"}
        </Button>
        </form>
      </main>
    </div>
  );
}
