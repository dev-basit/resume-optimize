import type { Metadata } from "next";
import { ModelSettings } from "@/components/settings/ModelSettings";
import { requireAdminPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Settings · Resume Optimizer" };

export default async function SettingsPage() {
  await requireAdminPage();
  return <ModelSettings />;
}
