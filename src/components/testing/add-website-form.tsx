"use client";

import React, { useState } from "react";
import { Button, Input } from "@/components/ui/primitives";
import { normalizeInputUrl } from "@/lib/url-input";
import type { WebsiteRecord } from "@/lib/db/types";

/** Adds a website in one step, creating a first project behind the scenes if needed. */
export function AddWebsiteForm({ onAdded }: { onAdded: (website: WebsiteRecord) => void }) {
  const [url, setUrl] = useState("");
  const [allowed, setAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const post = async <T,>(path: string, body: unknown): Promise<T> => {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(data.error || "Could not save. Try again.");
    return data;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    let parsed: URL;
    try {
      parsed = new URL(normalizeInputUrl(url));
      if (!parsed.hostname.includes(".")) throw new Error();
    } catch {
      setError("Enter a website address, such as example.com.");
      return;
    }
    if (!allowed) {
      setError("Confirm that you are allowed to test this website.");
      return;
    }
    setBusy(true);
    try {
      const listed = (await (await fetch("/api/projects")).json()) as { projects?: Array<{ id: string }> };
      const projectId =
        listed.projects?.[0]?.id ??
        (await post<{ project: { id: string } }>("/api/projects", { name: "My websites" })).project.id;
      const { website } = await post<{ website: WebsiteRecord }>("/api/websites", {
        projectId,
        name: parsed.hostname.replace(/^www\./, ""),
        url: parsed.toString(),
        isAuthorized: true,
        ownershipConfirmed: true,
      });
      setUrl("");
      setAllowed(false);
      onAdded(website);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <label htmlFor="new-site" className="block text-sm font-semibold">
        Website address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="new-site"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="yourwebsite.com"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
        />
        <Button type="submit" disabled={busy} className="shrink-0">
          {busy ? "Adding" : "Add website"}
        </Button>
      </div>
      <label className="flex items-start gap-2 text-sm text-[var(--text-muted)]">
        <input type="checkbox" checked={allowed} onChange={(e) => setAllowed(e.target.checked)} className="mt-1" />
        I own this website or have permission to test it.
      </label>
      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
    </form>
  );
}
