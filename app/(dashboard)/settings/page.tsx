import type { Metadata } from "next";
import { SettingsScreen } from "@/components/settings/SettingsScreen";
import { requireAdminPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Settings · Resume Optimizer" };

export default async function SettingsPage() {
  await requireAdminPage();
  return <SettingsScreen />;
}
