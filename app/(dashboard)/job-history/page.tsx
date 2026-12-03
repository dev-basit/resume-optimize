import type { Metadata } from "next";
import { JobHistory } from "@/components/jobHistory/JobHistory";

export const metadata: Metadata = { title: "Job History · Resume Optimizer" };

export default function JobHistoryPage() {
  return <JobHistory />;
}
