import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/db";
import { AuthForm } from "@/components/auth/auth-form";
import { getMissingConfig, SETUP_MESSAGE } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function AuthPage() {
  const auth = await getAuthContext();
  if (auth) {
    redirect(auth.activeWorkspace ? "/app" : "/onboarding");
  }

  return (
    <Suspense fallback={null}>
      <AuthForm
        oauthConfigured={isSupabaseConfigured()}
        setupMessage={getMissingConfig().length > 0 ? SETUP_MESSAGE : null}
      />
    </Suspense>
  );
}
