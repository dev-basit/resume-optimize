"use client";

import { useState } from "react";

const TOKEN = /("(?:\\.|[^"\\])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

/** Pretty-printed, syntax-highlighted JSON with a copy button. */
export function JsonView({ value, maxHeightClass = "max-h-96" }: { value: unknown; maxHeightClass?: string }) {
  const [copied, setCopied] = useState(false);
  const text = typeof value === "string" ? prettyIfJson(value) : JSON.stringify(value, null, 2);

  const parts: { text: string; cls: string }[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: text.slice(last, index), cls: "" });
    const token = match[0];
    const cls = token.startsWith('"')
      ? token.trimEnd().endsWith(":")
        ? "text-indigo-700 dark:text-indigo-300"
        : "text-emerald-700 dark:text-emerald-300"
      : /true|false|null/.test(token)
        ? "text-amber-700 dark:text-amber-300"
        : "text-sky-700 dark:text-sky-300";
    parts.push({ text: token, cls });
    last = index + token.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), cls: "" });

  return (
    <div className="relative">
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            // clipboard unavailable
          }
        }}
        className="absolute right-2 top-2 rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <pre className={`${maxHeightClass} overflow-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3 pr-16 font-mono text-xs leading-5 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200`}>
        {parts.map((p, i) => (p.cls ? <span key={i} className={p.cls}>{p.text}</span> : p.text))}
      </pre>
    </div>
  );
}

function prettyIfJson(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}
