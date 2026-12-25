"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { Button, Input } from "@/components/ui/primitives";

type AuthMode = "login" | "signup" | "reset";

export function AuthForm({
  oauthConfigured,
  setupMessage,
}: {
  oauthConfigured: boolean;
  setupMessage: string | null;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const modeParam = params.get("mode");
  const initialMode: AuthMode =
    modeParam === "signup" ? "signup" : modeParam === "reset" ? "reset" : "login";

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [resetTokenSent, setResetTokenSent] = useState(false);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error"));
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      if (mode === "login") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json()) as { error?: string; workspaces?: unknown[] };
        if (!res.ok) {
          setError(data.error ?? "Sign in failed.");
          return;
        }
        router.push(data.workspaces && data.workspaces.length > 0 ? "/app" : "/onboarding");
        router.refresh();
      } else if (mode === "signup") {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            email,
            password,
            workspaceName: workspaceName.trim() || undefined,
          }),
        });
        const data = (await res.json()) as { error?: string; workspace?: unknown };
        if (!res.ok) {
          setError(data.error ?? "Account creation failed.");
          return;
        }
        router.push(data.workspace ? "/app/testing" : "/onboarding");
        router.refresh();
      } else if (mode === "reset") {
        if (!resetTokenSent) {
          const res = await fetch("/api/auth/reset", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email }),
          });
          const data = (await res.json()) as {
            error?: string;
            message?: string;
            devResetToken?: string;
          };
          if (!res.ok) {
            setError(data.error ?? "Reset request failed.");
            return;
          }
          setResetTokenSent(true);
          if (data.devResetToken) {
            setDevResetToken(data.devResetToken);
            setResetToken(data.devResetToken);
          }
          setNotice(data.message ?? "Check your email for a reset token.");
        } else {
          const res = await fetch("/api/auth/reset", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: resetToken, newPassword: password }),
          });
          const data = (await res.json()) as { error?: string };
          if (!res.ok) {
            setError(data.error ?? "Password update failed.");
            return;
          }
          setNotice("Password updated. You can now sign in.");
          setMode("login");
          setResetTokenSent(false);
          setPassword("");
        }
      }
    } catch {
      setError("Could not reach SiteIQ. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleOAuth = async () => {
    setError(null);
    const res = await fetch("/api/auth/oauth");
    const data = (await res.json()) as { configured?: boolean; url?: string; error?: string };
    if (res.ok && data.url) {
      window.location.href = data.url;
    } else {
      setError(data.error ?? "Google sign-in is not available here. Use your email instead.");
    }
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const action =
    mode === "login"
      ? "Sign in"
      : mode === "signup"
        ? "Create account"
        : resetTokenSent
          ? "Update password"
          : "Send reset code";

  const textLink = "font-semibold text-[var(--accent)] hover:underline";

  return (
    <div className="flex min-h-screen flex-col items-center bg-[var(--band)] px-4 py-10 sm:justify-center">
      <Link href="/" aria-label="SiteIQ home" className="mb-6 text-[var(--on-band)]">
        <SiteIQLogo size={32} />
      </Link>

      <main className="w-full max-w-md rounded-2xl bg-[var(--surface)] p-6 sm:p-8">
        <h1 className="text-2xl font-bold">
          {mode === "login" ? "Sign in" : mode === "signup" ? "Create your free account" : "Reset your password"}
        </h1>

        {setupMessage && (
          <p role="status" className="mt-4 rounded-[10px] bg-[var(--warning-soft)] px-3 py-2 text-sm text-[var(--warning)]">
            {setupMessage}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 rounded-[10px] bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-4 rounded-[10px] bg-[var(--success-soft)] px-3 py-2 text-sm text-[var(--success)]">
            {notice}
            {devResetToken && " The code has been filled in for you."}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === "signup" && (
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>Your name</span>
              <Input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </label>
          )}

          <label className="block space-y-1.5 text-sm font-semibold">
            <span>Email</span>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>

          {mode === "reset" && resetTokenSent && (
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>Reset code from your email</span>
              <Input required value={resetToken} onChange={(e) => setResetToken(e.target.value)} />
            </label>
          )}

          {(mode !== "reset" || resetTokenSent) && (
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>{mode === "reset" ? "New password" : "Password"}</span>
              <Input
                type="password"
                required
                minLength={mode === "login" ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "login" ? "" : "At least 8 characters"}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
              />
            </label>
          )}

          {mode === "signup" && (
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>
                Team or project name <span className="font-normal text-[var(--text-subtle)]">(optional)</span>
              </span>
              <Input value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} />
            </label>
          )}

          <Button type="submit" size="lg" className="w-full" disabled={loading || Boolean(setupMessage)}>
            {loading ? "One moment" : action}
          </Button>
        </form>

        {mode !== "reset" && oauthConfigured && !setupMessage && (
          <Button type="button" variant="secondary" className="mt-3 w-full" onClick={handleGoogleOAuth}>
            Continue with Google
          </Button>
        )}

        <div className="mt-6 space-y-2 border-t border-[var(--border)] pt-5 text-sm text-[var(--text-muted)]">
          {mode === "login" ? (
            <>
              <p>
                New to SiteIQ?{" "}
                <button type="button" className={textLink} onClick={() => switchMode("signup")}>
                  Create an account
                </button>
              </p>
              <p>
                <button type="button" className={textLink} onClick={() => switchMode("reset")}>
                  Forgot your password?
                </button>
              </p>
            </>
          ) : (
            <p>
              <button type="button" className={textLink} onClick={() => switchMode("login")}>
                Back to sign in
              </button>
            </p>
          )}
        </div>
      </main>

      <p className="mt-6 text-sm text-[var(--on-band-muted)]">
        Just want a quick look?{" "}
        <Link href="/" className="font-semibold text-[var(--on-band)] underline">
          Check a site without an account
        </Link>
      </p>
    </div>
  );
}
