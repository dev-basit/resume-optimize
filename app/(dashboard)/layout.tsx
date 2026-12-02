import { Sidebar } from "@/components/layout/Sidebar";
import { ServerStartupModal } from "@/components/ServerStartupModal";
import { ThemePreferenceModal } from "@/components/theme/ThemePreferenceModal";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    // `group/layout` lets the main area react to the sidebar state (data-sidebar on <aside>).
    <div className="group/layout flex min-h-screen flex-1 flex-col bg-zinc-50 lg:flex-row dark:bg-black">
      <ServerStartupModal />
      <ThemePreferenceModal />
      <Sidebar />
      {/* Sidebar collapsed: content uses the full width with 2vw side margins. */}
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-6 lg:py-6 lg:group-has-[[data-sidebar=collapsed]]/layout:px-[2vw]">
        <div className="mx-auto w-full max-w-6xl lg:group-has-[[data-sidebar=collapsed]]/layout:max-w-none">{children}</div>
      </main>
    </div>
  );
}
