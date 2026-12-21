import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const auth = await getAuthContext();
  if (!auth) {
    redirect("/auth");
  }
  if (!auth.activeWorkspace) {
    redirect("/onboarding");
  }

  return (
    <AppShell
      user={auth.user}
      workspaces={auth.workspaces}
      activeWorkspace={auth.activeWorkspace}
    >
      {children}
    </AppShell>
  );
}
