import { ProfileManager } from "@/components/profiles/ProfileManager";
import { requireAdminPage } from "@/lib/auth/session";

export const metadata = { title: "Profiles · Resume Optimizer" };

export default async function ProfilesPage() {
  await requireAdminPage();
  return <ProfileManager />;
}
