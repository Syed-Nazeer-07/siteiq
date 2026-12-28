import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const auth = await getAuthContext();
  if (!auth) {
    redirect("/auth");
  }
  if (auth.activeWorkspace) {
    redirect("/app");
  }

  return <OnboardingWizard />;
}
