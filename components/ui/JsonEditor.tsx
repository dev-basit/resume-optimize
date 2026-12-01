"use client";

import { useState } from "react";
import { buttonStyles, cx, textareaStyles } from "@/components/resume/ui";

export function isValidJson(text: string): boolean {
  if (!text.trim()) return true;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/** Pretty-print a stored JSON value for editing. */
export function toEditableJson(value: unknown): string {
  try {
    return JSON.stringify(value ?? {}, null, 2);
  } catch {
    return "{}";
  }
}

/**
 * A plain JSON text editor. The app keeps these JSONs schema-agnostic (the user
 * owns the schema), so this only offers formatting and a validity hint.
 */
export function JsonEditor({
  value,
  onChange,
  rows = 16,
  disabled,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  disabled?: boolean;
  id?: string;
}) {
  const [error, setError] = useState<string | null>(null);

  function format() {
    try {
      onChange(JSON.stringify(JSON.parse(value || "{}"), null, 2));
      setError(null);
    } catch {
      setError("Invalid JSON — fix it before formatting.");
    }
  }

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs text-zinc-500 dark:text-zinc-400">JSON · schema is yours to define</span>
        <button type="button" className={buttonStyles.ghost} onClick={format} disabled={disabled}>
          Format
        </button>
      </div>
      <textarea
        id={id}
        rows={rows}
        value={value}
        spellCheck={false}
        disabled={disabled}
        onChange={(e) => {
          onChange(e.target.value);
          if (error) setError(null);
        }}
        onBlur={() => setError(isValidJson(value) ? null : "Invalid JSON.")}
        className={cx(textareaStyles, "font-mono text-xs leading-5")}
      />
      {error ? <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}
