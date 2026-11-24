import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/Sidebar";
import { ResumeOptimizer } from "@/components/resume/ResumeOptimizer";

export const metadata: Metadata = { title: "Quick Generate · Resume Optimizer" };

/** The original one-click optimizer (resume + JD → tailored resume, cover letter, PDFs). */
export default function QuickGeneratePage() {
  return (
    <>
      <PageHeader
        title="Quick Generate"
        description="One-click tailored resume and cover letter from an uploaded resume and a job description. Independent of the step-based processing pipeline."
      />
      <ResumeOptimizer />
    </>
  );
}
