"use client";

import { useState } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { cx } from "@/components/resume/ui";
import { ModelSettings } from "./ModelSettings";
import { FollowDatesSettings } from "./FollowDatesSettings";

type Tab = "models" | "follow";

const TABS: { key: Tab; label: string }[] = [
  { key: "models", label: "Step Models" },
  { key: "follow", label: "Follow Dates" },
];

/** Settings screen with two tabs: Step Models (existing) and Follow Dates (new). */
export function SettingsScreen() {
  const [tab, setTab] = useState<Tab>("models");

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Configure the generation step models and the follow-up scheduling intervals."
      />

      <div className="mb-5 flex gap-1 border-b border-zinc-200 dark:border-zinc-800">
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              aria-pressed={active}
              className={cx(
                "-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition",
                active
                  ? "border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400"
                  : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === "models" ? <ModelSettings /> : <FollowDatesSettings />}
    </div>
  );
}
