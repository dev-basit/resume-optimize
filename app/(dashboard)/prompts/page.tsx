import type { Metadata } from "next";
import { PromptManager } from "@/components/prompts/PromptManager";

export const metadata: Metadata = { title: "Prompts · Resume Optimizer" };

export default function PromptsPage() {
  return <PromptManager />;
}
