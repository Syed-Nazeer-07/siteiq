import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppLoading } from "@/components/app-loading";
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
      {/*
        Here and not in a loading.tsx: this one shows on a first load only. A loading.tsx
        shows on every click, and React then holds the new page back for 300 ms.
      */}
      <Suspense fallback={<AppLoading />}>{children}</Suspense>
    </AppShell>
  );
}
