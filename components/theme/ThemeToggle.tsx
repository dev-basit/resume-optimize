"use client";

import { cx } from "@/components/resume/ui";
import { MoonIcon, SunIcon } from "@/components/theme/icons";
import { useTheme } from "@/components/theme/ThemeProvider";

/**
 * Sidebar theme switcher. Styled to match the other sidebar footer controls
 * (Logout / Collapse). Clicking flips between dark and light, applying and
 * persisting the change immediately. `labelClassName` carries the sidebar's
 * collapsed label fade so the text hides/reveals with the rest of the sidebar.
 */
export function ThemeToggle({
  collapsed = false,
  labelClassName,
}: {
  collapsed?: boolean;
  labelClassName?: string;
}) {
  const { theme, saving, setTheme } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      disabled={saving}
      aria-label={label}
      title={label}
      className="flex w-full items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-60 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
    >
      <span className="size-5 shrink-0">{theme === "dark" ? <SunIcon /> : <MoonIcon />}</span>
      <span className={collapsed ? labelClassName : undefined}>
        {theme === "dark" ? "Light mode" : "Dark mode"}
      </span>
    </button>
  );
}
