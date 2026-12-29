"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { apiWrite } from "@/lib/api-write";
import { Button, Input } from "@/components/ui/primitives";
import type { TestRunRecord } from "@/lib/db/types";

const send = async <T,>(path: string, method: string, body: unknown): Promise<T> => {
  const res = await apiWrite(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Could not start the test. Try again.");
  return data;
};

/** Shown on a run that came across a sign-in form and did not get past it. */
export function SignInPrompt({ run }: { run: TestRunRecord }) {
  const router = useRouter();
  const [login, setLogin] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const page = run.metrics_json?.signInPage ?? "";
  const failed = run.metrics_json?.signedIn === false;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!login.trim() || !secret) return setError("Enter both the demo ID and its password.");
    setError(null);
    setBusy(true);
    try {
      await send(`/api/websites/${run.website_id}`, "PATCH", {
        testCredentials: { email: login.trim(), password: secret },
      });
      const started = await send<{ run: { id: string } }>("/api/runs", "POST", {
        websiteId: run.website_id,
        suiteId: run.suite_id,
        mode: run.mode,
        nlPrompt: run.nl_prompt,
      });
      router.push(`/app/live/${started.run.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the test. Try again.");
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      autoComplete="off"
      className="space-y-3 rounded-lg border-l-8 border-[var(--highlight)] bg-[var(--bg-subtle)] px-4 py-4"
    >
      <h2 className="text-xl">{failed ? "That demo sign-in did not work" : "This site has a sign-in page"}</h2>
      <p className="text-sm text-[var(--text-muted)]">
        {failed ? "Check the details and try again. " : "Give a demo account to test what is behind it. "}
        Use one made for testing, never your own password.
        <span className="mt-1 block break-all">{page}</span>
      </p>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        {/* Names and hints chosen so the browser does not fill in the person's own sign-in. */}
        <label className="block text-sm font-medium">
          Demo email or ID
          <Input name="test-account" autoComplete="off" data-1p-ignore data-lpignore="true" value={login} onChange={(e) => setLogin(e.target.value)} className="mt-1.5" />
        </label>
        <label className="block text-sm font-medium">
          Demo password
          <Input name="test-account-secret" type="password" autoComplete="new-password" data-1p-ignore data-lpignore="true" value={secret} onChange={(e) => setSecret(e.target.value)} className="mt-1.5" />
        </label>
        <Button type="submit" disabled={busy}>
          {busy ? "Starting" : "Test signed in"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
    </form>
  );
}
