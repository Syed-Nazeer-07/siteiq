import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";
import { isGoogleSignInEnabled } from "@/lib/auth/providers";
import { isSupabaseConfigured } from "@/lib/db";
import { AuthForm, type AuthMode } from "@/components/auth/auth-form";
import { getMissingConfig, SETUP_MESSAGE } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; error?: string }>;
}) {
  const [{ mode, error }, auth] = await Promise.all([searchParams, getAuthContext()]);
  const initialMode: AuthMode = mode === "signup" || mode === "reset" ? mode : "login";
  // A reset link must work even if this browser already has a session.
  if (auth && initialMode !== "reset") {
    redirect(auth.activeWorkspace ? "/app" : "/onboarding");
  }

  return (
    <AuthForm
      key={initialMode}
      initialMode={initialMode}
      oauthError={error ?? null}
      googleEnabled={await isGoogleSignInEnabled()}
      resetByEmailLink={isSupabaseConfigured()}
      setupMessage={getMissingConfig().length > 0 ? SETUP_MESSAGE : null}
    />
  );
}
