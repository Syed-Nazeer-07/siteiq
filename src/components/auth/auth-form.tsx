"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { enter } from "@/lib/enter";
import { Eye, EyeOff } from "lucide-react";
import { SiteIQLogo } from "@/components/siteiq-logo";
import { EXAMPLE_RESULT } from "@/components/landing/example-result";
import { Sheet } from "@/components/landing/quick-check";
import { ThemeToggle } from "@/components/landing/theme-toggle";

export type AuthMode = "login" | "signup" | "reset";

const OAUTH_ERRORS: Record<string, string> = {
  cancelled: "Google sign-in was cancelled.",
  failed: "Google sign-in did not finish. Try again, or use your email.",
};

const INPUT =
  "h-14 w-full rounded-[3px] border-[2.5px] border-[var(--text)] bg-[var(--surface)] px-4 text-lg font-medium placeholder:font-normal placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)]";
const PRIMARY =
  "lift h-16 w-full rounded-[3px] bg-[var(--accent)] text-lg font-bold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:pointer-events-none disabled:opacity-60";
const LINK = "font-bold text-[var(--accent)] underline-offset-4 hover:underline";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-bold">
      <span className="mb-1.5 block">
        {label} {hint && <span className="font-normal text-[var(--text-subtle)]">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <input {...props} type={shown ? "text" : "password"} className={`${INPUT} pr-12`} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label="Show password"
        aria-pressed={shown}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent)]"
      >
        {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </span>
  );
}

const GoogleMark = () => (
  <svg viewBox="0 0 18 18" className="h-4 w-4" aria-hidden="true">
    <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
    <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z" />
    <path fill="#FBBC05" d="M3.96 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3-2.33z" />
    <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z" />
  </svg>
);

export function AuthForm({
  initialMode,
  oauthError,
  googleEnabled,
  resetByEmailLink,
  setupMessage,
}: {
  initialMode: AuthMode;
  oauthError: string | null;
  googleEnabled: boolean;
  /** Supabase emails a link; local mode hands out a one-time code. */
  resetByEmailLink: boolean;
  setupMessage: string | null;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  /** The local one-time code, or the recovery token from an emailed link. */
  const [resetToken, setResetToken] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const [busy, setBusy] = useState<"form" | "google" | null>(null);
  const [error, setError] = useState<string | null>(oauthError ? (OAUTH_ERRORS[oauthError] ?? null) : null);
  const [notice, setNotice] = useState<string | null>(null);

  // Supabase reset links return here with the token in the address fragment.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const token = hash.get("type") === "recovery" ? hash.get("access_token") : null;
      if (!token && !hash.get("error_code")) return;
      // Take the token out of the address bar and history.
      window.history.replaceState(null, "", window.location.pathname + "?mode=reset");
      setMode("reset");
      if (token) {
        setResetToken(token);
        setChoosing(true);
      } else {
        setError("That reset link has expired. Send a new one.");
      }
    });
    return () => window.clearTimeout(timer);
  }, []);

  // Leaving for Google and coming back with the browser's Back button restores this page as it was.
  useEffect(() => {
    const restore = () => setBusy(null);
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  const call = async (url: string, method: string, body: unknown) => {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
      devResetToken?: string;
      workspace?: unknown;
      workspaces?: unknown[];
    };
    if (!res.ok || data.error) throw new Error(data.error ?? "Something went wrong. Try again.");
    return data;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy("form");
    try {
      if (mode === "login") {
        const data = await call("/api/auth/login", "POST", { email, password });
        enter(data.workspaces?.length ? "/app" : "/onboarding");
        return; // stay busy until the next screen appears
      }
      if (mode === "signup") {
        const data = await call("/api/auth/signup", "POST", {
          name,
          email,
          password,
          workspaceName: workspaceName.trim() || undefined,
        });
        enter(data.workspace ? "/app" : "/onboarding");
        return;
      }
      if (choosing) {
        await call("/api/auth/reset", "PUT", { token: resetToken, newPassword: password });
        setMode("login");
        setChoosing(false);
        setPassword("");
        setNotice("Password updated. Sign in with your new password.");
      } else {
        const data = await call("/api/auth/reset", "POST", { email });
        if (resetByEmailLink) {
          setLinkSent(true);
        } else if (data.devResetToken) {
          setChoosing(true);
          setResetToken(data.devResetToken);
          setNotice("Local mode: the reset code is filled in for you.");
        } else {
          setError("This installation has no email set up, so it cannot send a reset code.");
        }
      }
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Could not reach SiteIQ. Check your connection and try again."
          : err instanceof Error
            ? err.message
            : "Something went wrong. Try again."
      );
    }
    setBusy(null);
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy("google");
    try {
      const res = await fetch("/api/auth/oauth");
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw new Error(data.error);
      window.location.assign(data.url);
    } catch (err) {
      setError((err instanceof Error && err.message) || "Google sign-in did not start. Use your email instead.");
      setBusy(null);
    }
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setPassword("");
    setChoosing(false);
    setLinkSent(false);
    window.history.replaceState(null, "", next === "login" ? "/auth" : `/auth?mode=${next}`);
  };

  const heading =
    mode === "login" ? "Sign in" : mode === "signup" ? "Create your free account" : choosing ? "Choose a new password" : "Reset your password";
  const action =
    mode === "login"
      ? "Sign in"
      : mode === "signup"
        ? "Create account"
        : choosing
          ? "Update password"
          : resetByEmailLink
            ? "Email me a reset link"
            : "Get a reset code";
  const intro =
    mode === "login"
      ? "Your websites and test results are where you left them."
      : mode === "signup"
        ? "Full browser tests are free with an account."
        : choosing
          ? "Use at least 8 characters."
          : "Enter the email you signed up with.";
  const other: AuthMode = mode === "login" ? "signup" : "login";
  const working =
    mode === "login" ? "Signing in" : mode === "signup" ? "Creating your account" : choosing ? "Updating" : "Sending";

  return (
    <div className="min-h-screen overflow-x-clip">
      <header className="mx-auto w-full max-w-[86rem] px-5 sm:px-8">
        <div className="flex h-20 items-center justify-between gap-3 border-b-2 border-[var(--text)]">
          <Link href="/" aria-label="SiteIQ home">
            <SiteIQLogo size={28} />
          </Link>
          <div className="flex items-center gap-2 sm:gap-5">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => switchMode(other)}
              className="lift h-11 whitespace-nowrap rounded-[3px] border-2 border-[var(--text)] px-4 text-sm font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] sm:px-6"
            >
              {other === "signup" ? "Create free account" : "Sign in"}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-[86rem] items-start gap-10 px-5 pb-20 pt-10 sm:px-8 sm:pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <main className="mx-auto w-full max-w-md lg:mx-0">
          <h1 className={`display leading-[1.02] tracking-[-0.03em] ${mode === "login" ? "text-[clamp(2.5rem,4.6vw,4.25rem)]" : "text-[clamp(2.25rem,3.4vw,3rem)]"}`}>{heading}</h1>
          <p className="mt-4 text-xl leading-snug">{intro}</p>

          <div aria-live="polite">
            {setupMessage && (
              <p className="mt-5 bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]">{setupMessage}</p>
            )}
            {error && (
              <p role="alert" className="mt-5 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
                {error}
              </p>
            )}
            {notice && (
              <p className="mt-5 bg-[var(--success-soft)] px-4 py-3 text-sm text-[var(--success)]">{notice}</p>
            )}
          </div>

          {linkSent ? (
            <p className="mt-5 text-[var(--text-muted)]">
              If an account exists for <strong className="break-all text-[var(--text)]">{email}</strong>, a reset link is
              on its way. Open it on this device to choose a new password.
            </p>
          ) : (
            <>
              {mode !== "reset" && googleEnabled && !setupMessage && (
                <>
                  <button
                    type="button"
                    onClick={handleGoogle}
                    disabled={busy !== null}
                    className="lift mt-6 flex h-12 w-full items-center justify-center gap-2.5 rounded-[3px] border-2 border-[var(--text)] font-bold disabled:opacity-60"
                  >
                    <GoogleMark />
                    {busy === "google" ? "Opening Google" : "Continue with Google"}
                  </button>
                  <p className="my-5 flex items-center gap-3 text-sm text-[var(--text-subtle)]">
                    <span className="h-px flex-1 bg-[var(--border)]" />
                    or with email
                    <span className="h-px flex-1 bg-[var(--border)]" />
                  </p>
                </>
              )}

              <form onSubmit={handleSubmit} className={`space-y-4 ${mode !== "reset" && googleEnabled ? "" : "mt-6"}`}>
                {mode === "signup" && (
                  <Field label="Your name">
                    <input className={INPUT} required minLength={2} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                  </Field>
                )}
                {!choosing && (
                  <Field label="Email">
                    <input className={INPUT} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                  </Field>
                )}
                {choosing && !resetByEmailLink && (
                  <Field label="Reset code">
                    <input className={INPUT} required value={resetToken} onChange={(e) => setResetToken(e.target.value)} />
                  </Field>
                )}
                {(mode !== "reset" || choosing) && (
                  <Field label={mode === "reset" ? "New password" : "Password"} hint={mode === "login" ? "" : "(8 characters or more)"}>
                    <PasswordInput
                      required
                      minLength={mode === "login" ? 1 : 8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                    />
                  </Field>
                )}
                {mode === "signup" && (
                  <Field label="Team or project name" hint="(optional)">
                    <input className={INPUT} minLength={2} value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} />
                  </Field>
                )}
                <button type="submit" className={PRIMARY} disabled={busy !== null || Boolean(setupMessage)}>
                  {busy === "form" ? working : action}
                </button>
              </form>
            </>
          )}

          <div className="mt-6 space-y-2 border-t border-[var(--border)] pt-5 text-sm text-[var(--text-muted)]">
            {mode === "login" ? (
              <>
                <p>
                  New to SiteIQ?{" "}
                  <button type="button" className={LINK} onClick={() => switchMode("signup")}>
                    Create an account
                  </button>
                </p>
                <p>
                  <button type="button" className={LINK} onClick={() => switchMode("reset")}>
                    Forgot your password?
                  </button>
                </p>
              </>
            ) : (
              <p>
                <button type="button" className={LINK} onClick={() => switchMode("login")}>
                  Back to sign in
                </button>
              </p>
            )}
            <p>
              <Link href="/#check" className={LINK}>
                Check a site without an account
              </Link>
            </p>
          </div>
        </main>

        <div className="hidden min-w-0 border border-t-8 border-[var(--border)] border-t-[var(--accent)] bg-[var(--surface)] shadow-[var(--shadow-lift)] lg:block">
          <Sheet result={EXAMPLE_RESULT} isExample />
        </div>
      </div>
    </div>
  );
}
