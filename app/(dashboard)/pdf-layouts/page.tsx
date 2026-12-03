import { PdfLayoutManager } from "@/components/pdfLayouts/PdfLayoutManager";
import { requireAdminPage } from "@/lib/auth/session";

export const metadata = { title: "PDF Layouts · Resume Optimizer" };

export default async function PdfLayoutsPage() {
  await requireAdminPage();
  return <PdfLayoutManager />;
}
