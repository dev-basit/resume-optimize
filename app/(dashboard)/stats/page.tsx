import type { Metadata } from "next";
import { StatsDashboard } from "@/components/stats/StatsDashboard";

export const metadata: Metadata = { title: "Stats · Resume Optimizer" };

export default function StatsPage() {
  return <StatsDashboard />;
}
