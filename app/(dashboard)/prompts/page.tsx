import type { Metadata } from "next";
import { PromptManager } from "@/components/prompts/PromptManager";
import { requireAdminPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Prompts · Resume Optimizer" };

export default async function PromptsPage() {
  await requireAdminPage();
  return <PromptManager />;
}
