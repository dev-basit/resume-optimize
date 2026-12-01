import type { Metadata } from "next";
import { ResumeLibrary } from "@/components/resumes/ResumeLibrary";

export const metadata: Metadata = { title: "Base Resumes · Resume Optimizer" };

export default function ResumeLibraryPage() {
  return <ResumeLibrary />;
}
