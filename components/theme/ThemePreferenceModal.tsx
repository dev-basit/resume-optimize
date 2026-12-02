"use client";

import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/resume/ui";
import { MoonIcon, SunIcon } from "@/components/theme/icons";
import { useTheme } from "@/components/theme/ThemeProvider";
import type { ThemePreference } from "@/types/profile";

const OPTIONS: { value: ThemePreference; label: string; description: string; icon: typeof MoonIcon }[] = [
  { value: "dark", label: "Dark", description: "Easier on the eyes in low light.", icon: MoonIcon },
  { value: "light", label: "Light", description: "Bright, high-contrast interface.", icon: SunIcon },
];

/**
 * First-time theme chooser. Appears only while the signed-in user has no saved
 * preference (needsChoice); choosing applies the theme immediately and persists
 * it, after which it never shows again. Not dismissable — a choice is required.
 */
export function ThemePreferenceModal() {
  const { needsChoice, setTheme, error } = useTheme();
  const [pending, setPending] = useState<ThemePreference | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!needsChoice) return;
    dialogRef.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [needsChoice]);

  if (!needsChoice) return null;

  async function choose(value: ThemePreference) {
    setPending(value);
    const ok = await setTheme(value);
    // On success the preference is set and this modal unmounts; on failure it
    // stays open with the error surfaced from context.
    if (!ok) setPending(null);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-choice-title"
        aria-describedby="theme-choice-desc"
        tabIndex={-1}
        className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-xl outline-none dark:border-zinc-800 dark:bg-zinc-900"
      >
        <h2 id="theme-choice-title" className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          Choose your theme
        </h2>
        <p id="theme-choice-desc" className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
          Pick how the app should look. You can change this anytime from the sidebar.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3">
          {OPTIONS.map(({ value, label, description, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => choose(value)}
              disabled={pending !== null}
              aria-busy={pending === value}
              className={cx(
                "flex flex-col items-center gap-2 rounded-xl border p-4 text-center transition",
                "border-zinc-200 bg-white hover:border-indigo-400 hover:bg-indigo-50 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/40",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60",
                pending === value && "border-indigo-500 dark:border-indigo-500",
              )}
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                <Icon className="size-5" />
              </span>
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">{label}</span>
              <span className="text-xs leading-5 text-zinc-500 dark:text-zinc-400">{description}</span>
            </button>
          ))}
        </div>

        {error ? (
          <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
