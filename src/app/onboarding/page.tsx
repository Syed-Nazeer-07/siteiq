import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const [auth, params] = await Promise.all([getAuthContext(), searchParams]);
  if (!auth) {
    redirect("/auth");
  }
  if (auth.activeWorkspace && !params.new) {
    redirect("/app");
  }

  return <OnboardingWizard />;
}
