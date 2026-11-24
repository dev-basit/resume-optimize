import { Sidebar } from "@/components/layout/Sidebar";
import { ServerStartupModal } from "@/components/ServerStartupModal";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen flex-1 flex-col bg-zinc-50 lg:flex-row dark:bg-black">
      <ServerStartupModal />
      <Sidebar />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-6 lg:py-6">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
