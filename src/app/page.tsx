import { getAuthContext } from "@/lib/auth/session";
import { LandingPage } from "@/components/landing/landing-page";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const auth = await getAuthContext();
  return <LandingPage isAuthenticated={Boolean(auth)} />;
}
