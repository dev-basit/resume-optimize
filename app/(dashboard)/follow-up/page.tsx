import type { Metadata } from "next";
import { FollowUp } from "@/components/followUp/FollowUp";

export const metadata: Metadata = { title: "Follow-Up · Resume Optimizer" };

export default function FollowUpPage() {
  return <FollowUp />;
}
