import { AccountSettings } from "@/components/settings/account-settings";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AccountSettingsPage() {
  const auth = await getAuthContext();
  if (!auth) return null;
  return <AccountSettings initialName={auth.user.name} email={auth.user.email} />;
}
