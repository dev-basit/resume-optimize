import type { Metadata } from "next";
import { ProcessingWorkspace } from "@/components/resumes/ProcessingWorkspace";

export const metadata: Metadata = { title: "Resume Processing · Resume Optimizer" };

export default function ResumesPage() {
  return <ProcessingWorkspace />;
}
