"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { Button, Input } from "@/components/ui/primitives";

type AuthMode = "login" | "signup" | "reset";

export function AuthForm({ oauthConfigured }: { oauthConfigured: boolean }) {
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
        router.push(data.workspace ? "/onboarding?step=2" : "/onboarding");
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
      setError("Network error while communicating with SiteIQ.");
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
      setError(data.error ?? "Google OAuth is not configured in this environment.");
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-12">
      {/* Left Distinct Auth Architectural Panel */}
      <div className="hidden flex-col justify-between border-r border-[var(--border)] bg-[var(--bg-subtle)] p-10 lg:col-span-5 lg:flex">
        <div>
          <Link href="/">
            <SiteIQLogo />
          </Link>
          <div className="mt-12 max-w-sm">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
              Workspace Access
            </p>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[var(--text)]">
              Deterministic browser testing and competitive telemetry
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
              Every project, credential, and test artifact is strictly isolated at the workspace
              boundary with server-side authorization and audit logging.
            </p>
          </div>
        </div>

        <div className="space-y-4 border-t border-[var(--border)] pt-6 text-xs text-[var(--text-muted)]">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
            <span>SSRF-guarded browser workers block internal networks and metadata IPs.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
            <span>Test credentials are encrypted with AES-256-GCM and redacted from logs.</span>
          </div>
          <div className="flex items-start gap-2.5">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
            <span>Signed HTTP-only session cookies with scrypt password hashing.</span>
          </div>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex flex-col justify-center px-6 py-12 lg:col-span-7">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Link href="/">
              <SiteIQLogo />
            </Link>
          </div>

          <div className="flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-1">
            {(
              [
                { id: "login", label: "Sign In" },
                { id: "signup", label: "Create Account" },
                { id: "reset", label: "Recovery" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
                  mode === tab.id
                    ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <h2 className="mt-6 text-xl font-semibold tracking-tight">
            {mode === "login"
              ? "Sign in to SiteIQ"
              : mode === "signup"
                ? "Create your SiteIQ account"
                : "Reset account password"}
          </h2>

          {error && (
            <div className="mt-4 rounded-md border border-red-500/30 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
              {error}
            </div>
          )}
          {notice && (
            <div className="mt-4 rounded-md border border-emerald-500/30 bg-[var(--success-soft)] px-3 py-2 text-xs text-[var(--success)]">
              {notice}
              {devResetToken && (
                <div className="mt-1 font-mono text-[11px]">
                  Local dev token populated below.
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === "signup" && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Full Name
                </label>
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  autoComplete="name"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                Work Email
              </label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="email"
              />
            </div>

            {mode === "reset" && resetTokenSent && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Reset Token
                </label>
                <Input
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste recovery token"
                />
              </div>
            )}

            {(mode !== "reset" || resetTokenSent) && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  {mode === "reset" ? "New Password" : "Password"}
                </label>
                <Input
                  type="password"
                  required
                  minLength={mode === "login" ? 1 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "login" ? "Enter password" : "Minimum 8 characters"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                />
              </div>
            )}

            {mode === "signup" && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
                  Workspace Name <span className="text-[var(--text-subtle)]">(optional)</span>
                </label>
                <Input
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Acme Engineering"
                />
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading
                ? "Processing..."
                : mode === "login"
                  ? "Sign In"
                  : mode === "signup"
                    ? "Create Account"
                    : resetTokenSent
                      ? "Update Password"
                      : "Request Reset Token"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          {mode !== "reset" && (
            <div className="mt-6 border-t border-[var(--border)] pt-5">
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={handleGoogleOAuth}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1H12v3.2h5.35c-.45 2.3-2.4 3.8-5.35 3.8a6.1 6.1 0 1 1 0-12.2c1.5 0 2.9.55 3.95 1.5l2.3-2.3A9.5 9.5 0 1 0 12 21.5c5.5 0 9.55-3.85 9.55-9.3 0-.65-.05-1.1-.2-1.1Z"
                  />
                </svg>
                Continue with Google
              </Button>
              {!oauthConfigured ? (
                <p className="mt-2 text-center text-[11px] text-[var(--text-subtle)]">
                  Google OAuth activates automatically when Supabase Auth credentials are set.
                </p>
              ) : (
                <p className="mt-2 text-center text-[11px] text-[var(--text-subtle)]">
                  Authenticates via Supabase PKCE OAuth callback (Google provider required in Supabase Auth).
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
