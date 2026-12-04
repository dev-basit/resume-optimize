import type { ReactNode } from "react";
import { cx } from "@/components/resume/ui";

/**
 * Lightweight, dependency-free analytics primitives (pure SVG/CSS) that follow
 * the app's Tailwind design system. Reused across the Stats dashboard.
 */

/** Distinct, reused palette so a domain keeps the same colour across every chart. */
export const CHART_COLORS = [
  "#6366f1", // indigo
  "#10b981", // emerald
  "#f59e0b", // amber
  "#f43f5e", // rose
  "#0ea5e9", // sky
  "#8b5cf6", // violet
  "#14b8a6", // teal
  "#f97316", // orange
  "#ec4899", // pink
  "#84cc16", // lime
  "#06b6d4", // cyan
  "#d946ef", // fuchsia
];

/** Neutral colour for the "Other / unmapped" bucket. */
export const OTHER_COLOR = "#a1a1aa";

export interface ChartDatum {
  label: string;
  value: number;
  color: string;
}

export function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  accent?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</p>
      <p
        className={cx(
          "mt-2 text-3xl font-semibold tabular-nums",
          accent ? "text-indigo-600 dark:text-indigo-400" : "text-zinc-900 dark:text-zinc-50",
        )}
      >
        {value}
      </p>
      {sub ? <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{sub}</p> : null}
    </div>
  );
}

/** Horizontal bars — good for comparing values across many long-named categories. */
export function BarChart({ data }: { data: ChartDatum[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (data.length === 0) {
    return <p className="py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">No data for this period.</p>;
  }
  return (
    <div className="space-y-2.5">
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-3">
          <div className="w-28 shrink-0 truncate text-right text-xs text-zinc-600 sm:w-36 dark:text-zinc-300" title={d.label}>
            {d.label}
          </div>
          <div className="relative h-5 flex-1 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-800">
            <div
              className="absolute inset-y-0 left-0 rounded transition-[width] duration-500"
              style={{ width: `${(d.value / max) * 100}%`, backgroundColor: d.color, minWidth: d.value > 0 ? "0.375rem" : 0 }}
            />
          </div>
          <div className="w-9 shrink-0 text-right text-xs font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">{d.value}</div>
        </div>
      ))}
    </div>
  );
}

/** Doughnut with a centred total and a legend — good for showing distribution/share. */
export function DoughnutChart({ data, total, centerLabel = "Generated" }: { data: ChartDatum[]; total: number; centerLabel?: string }) {
  const size = 176;
  const stroke = 26;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const sum = data.reduce((acc, d) => acc + d.value, 0);

  const active = data.filter((d) => d.value > 0);
  const lengthOf = (value: number) => (sum > 0 ? (value / sum) * circumference : 0);
  // Each segment starts where all previous ones ended (prefix sum, no mutation).
  const segments = active.map((d, i) => ({
    color: d.color,
    dash: lengthOf(d.value),
    offset: -active.slice(0, i).reduce((acc, prev) => acc + lengthOf(prev.value), 0),
  }));

  if (sum === 0) {
    return <p className="py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">No data for this period.</p>;
  }

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label="Distribution by engineering domain">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-zinc-100 dark:stroke-zinc-800" />
          {segments.map((s, i) => (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={s.color}
              strokeWidth={stroke}
              strokeDasharray={`${s.dash} ${circumference - s.dash}`}
              strokeDashoffset={s.offset}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">{total}</span>
          <span className="text-[11px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{centerLabel}</span>
        </div>
      </div>

      <ul className="grid min-w-0 flex-1 grid-cols-1 gap-y-1.5">
        {data
          .filter((d) => d.value > 0)
          .map((d) => (
            <li key={d.label} className="flex items-center gap-2 text-sm">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate text-zinc-700 dark:text-zinc-300" title={d.label}>
                {d.label}
              </span>
              <span className="shrink-0 tabular-nums text-zinc-500 dark:text-zinc-400">
                {d.value} - {sum > 0 ? Math.round((d.value / sum) * 100) : 0}%
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}
