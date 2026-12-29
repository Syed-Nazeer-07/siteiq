"use client";

import React, { useId, useState } from "react";
import { apiWrite } from "@/lib/api-write";
import { Button, Input } from "@/components/ui/primitives";
import { normalizeInputUrl } from "@/lib/url-input";
import type { WebsiteRecord } from "@/lib/db/types";

/** The browser only ever learns whether a test sign-in is saved, never what it is. */
export type AddedWebsite = Pick<WebsiteRecord, "id" | "name" | "url">;

const post = async <T,>(path: string, body: unknown): Promise<T> => {
  const res = await apiWrite(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || "Could not save. Try again.");
  return data;
};

/**
 * The one way to add a website: its address, and permission to test it. The name
 * comes from the page, and a first project is made behind the scenes if needed.
 */
export function AddWebsiteForm({
  onAdded,
  existing = [],
  submitLabel = "Add website",
  large = false,
  projectId: intoProject,
  askSignIn = true,
}: {
  onAdded: (website: AddedWebsite) => void | Promise<void>;
  /** An address already saved is reused instead of being added twice. */
  existing?: AddedWebsite[];
  submitLabel?: string;
  large?: boolean;
  projectId?: string;
  /** Off where the results ask for the test account instead, once a sign-in page is found. */
  askSignIn?: boolean;
}) {
  const id = useId();
  const [url, setUrl] = useState("");
  const [allowed, setAllowed] = useState(false);
  const [more, setMore] = useState(false);
  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parse = (value: string): URL | null => {
    try {
      const parsed = new URL(normalizeInputUrl(value));
      return parsed.hostname.includes(".") ? parsed : null;
    } catch {
      return null;
    }
  };
  const parsed = parse(url);
  const saved = parsed ? existing.find((w) => parse(w.url)?.href === parsed.href) : undefined;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!parsed) return setError("Enter a website address, such as example.com.");
    if (!saved && !allowed) return setError("Tick the box to confirm you may test this website.");
    setBusy(true);
    try {
      let website = saved;
      if (!website) {
        const listed = intoProject
          ? null
          : ((await (await fetch("/api/projects")).json()) as { projects?: Array<{ id: string }> });
        const projectId =
          intoProject ??
          listed?.projects?.[0]?.id ??
          (await post<{ project: { id: string } }>("/api/projects", { name: "My websites" })).project.id;
        website = (
          await post<{ website: WebsiteRecord }>("/api/websites", {
            projectId,
            name: name.trim() || undefined,
            url: parsed.toString(),
            isAuthorized: true,
            ownershipConfirmed: true,
            testCredentials: login || secret ? { email: login, password: secret } : undefined,
          })
        ).website;
      }
      await onAdded(website);
      setUrl("");
      setAllowed(false);
      setName("");
      setLogin("");
      setSecret("");
      setMore(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate autoComplete="off">
      <label htmlFor={`${id}-url`} className="sr-only">
        Website address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={`${id}-url`}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="yourwebsite.com"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          className={large ? "h-12 text-base" : ""}
        />
        <Button type="submit" size={large ? "lg" : "md"} disabled={busy} className="shrink-0">
          {busy ? "Working" : submitLabel}
        </Button>
      </div>

      {saved ? (
        <p className="text-sm text-[var(--text-muted)]">Already saved as {saved.name}.</p>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-sm text-[var(--text-muted)]">
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={allowed} onChange={(e) => setAllowed(e.target.checked)} className="mt-1" />
            I own this website or have permission to test it.
          </label>
          <button type="button" aria-expanded={more} onClick={() => setMore((v) => !v)} className="font-medium text-[var(--accent)] hover:underline">
            {more ? "Fewer options" : askSignIn ? "Name or test sign-in" : "Name it"}
          </button>
        </div>
      )}

      {more && !saved && (
        <div className="grid gap-3 border-t border-[var(--border)] pt-4 sm:grid-cols-2">
          <label className="block text-sm font-medium sm:col-span-2">
            Name <span className="font-normal text-[var(--text-subtle)]">(left empty, we use the site&apos;s own name)</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" />
          </label>
          {askSignIn && (
            <>
              <p className="text-sm text-[var(--text-muted)] sm:col-span-2">
                To test signing in, give a test account made for this. Never your own password.
              </p>
              {/* Names and hints chosen so the browser does not fill in the person's own sign-in. */}
              <label className="block text-sm font-medium">
                Test account email
                <Input name="test-account" autoComplete="off" data-1p-ignore data-lpignore="true" value={login} onChange={(e) => setLogin(e.target.value)} className="mt-1.5" />
              </label>
              <label className="block text-sm font-medium">
                Test account password
                <Input name="test-account-secret" type="password" autoComplete="new-password" data-1p-ignore data-lpignore="true" value={secret} onChange={(e) => setSecret(e.target.value)} className="mt-1.5" />
              </label>
            </>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
    </form>
  );
}
