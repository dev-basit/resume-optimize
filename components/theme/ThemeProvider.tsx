"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { request } from "@/lib/client/request";
import type { ThemePreference } from "@/types/profile";

interface ThemeContextValue {
  /** The theme currently applied to the document. */
  theme: ThemePreference;
  /** The saved preference; null while the user has not chosen yet. */
  preference: ThemePreference | null;
  /** True when the first-time chooser should be shown (no saved preference). */
  needsChoice: boolean;
  /** A persist request is in flight. */
  saving: boolean;
  /** The last persist error message, or null. */
  error: string | null;
  /** Apply + persist a theme. Resolves true on success, false if the save failed. */
  setTheme: (next: ThemePreference) => Promise<boolean>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Apply the theme to <html> so native controls and `dark:` styles follow it. */
function applyTheme(theme: ThemePreference) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}

/**
 * Centralized theme management. The server renders the correct class on <html>
 * from the user's saved preference (no flicker); this keeps React state and the
 * DOM in sync for live switching and persists every change to the database (the
 * source of truth). localStorage is intentionally not used.
 */
export function ThemeProvider({
  initialTheme,
  initialPreference,
  children,
}: {
  initialTheme: ThemePreference;
  initialPreference: ThemePreference | null;
  children: ReactNode;
}) {
  const [theme, setThemeState] = useState<ThemePreference>(initialTheme);
  const [preference, setPreference] = useState<ThemePreference | null>(initialPreference);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Guards against an older in-flight save overwriting a newer choice.
  const requestId = useRef(0);

  // Keep the document in sync on every theme change (live toggles, client nav).
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const setTheme = useCallback(
    async (next: ThemePreference): Promise<boolean> => {
      const previousTheme = theme;
      const previousPreference = preference;
      const id = ++requestId.current;

      // Optimistic: apply instantly so the UI never waits on the network.
      setThemeState(next);
      setPreference(next);
      setSaving(true);
      setError(null);
      try {
        await request<{ theme: ThemePreference }>("/api/auth/theme", { method: "PATCH", body: { theme: next } });
        if (id === requestId.current) setSaving(false);
        return true;
      } catch {
        // Roll back only if this is still the latest request.
        if (id === requestId.current) {
          setThemeState(previousTheme);
          setPreference(previousPreference);
          setSaving(false);
          setError("Could not save your theme. Please try again.");
        }
        return false;
      }
    },
    [theme, preference],
  );

  return (
    <ThemeContext.Provider
      value={{ theme, preference, needsChoice: preference === null, saving, error, setTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
  return ctx;
}
