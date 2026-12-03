import { EngineeringDomainManager } from "@/components/domains/EngineeringDomainManager";
import { requireAdminPage } from "@/lib/auth/session";

export const metadata = { title: "Engineering Domains · Resume Optimizer" };

export default async function EngineeringDomainsPage() {
  await requireAdminPage();
  return <EngineeringDomainManager />;
}
