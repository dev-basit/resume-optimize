import { AdminPanel } from "@/components/admin/AdminPanel";
import { requireAdminPage } from "@/lib/auth/session";

export const metadata = { title: "Admin · Resume Optimizer" };

export default async function AdminPage() {
  await requireAdminPage();
  return <AdminPanel />;
}
