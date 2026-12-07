"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { Alert, Card, Spinner, buttonStyles, cx, inputStyles, labelStyles } from "@/components/resume/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { errorMessage, request } from "@/lib/client/request";
import type { Role } from "@/types/profile";
import { BarChart, CHART_COLORS, DoughnutChart, OTHER_COLOR, StatCard, type ChartDatum } from "./charts";

type Preset = "today" | "week" | "month" | "custom";

interface DomainStat {
  name: string;
  label: string;
  count: number;
  share: number;
}

interface DeletedStats {
  total: number;
  domains: DomainStat[];
}

interface StatsResult {
  range: { from: string | null; to: string | null };
  totals: {
    generated: number;
    activeDomains: number;
    totalDomains: number;
    topDomain: { label: string; count: number } | null;
    activeBusinessDevelopers: number | null;
  };
  domains: DomainStat[];
  deleted: DeletedStats | null;
}

interface AdminUser {
  id: string;
  username: string;
  role: Role;
}

const OTHER_KEY = "__other__";
const ROLE_LABEL: Record<Role, string> = { admin: "Admin", business_developer: "Business Developer" };

const PRESETS: { key: Preset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This Week" },
  { key: "month", label: "Last Month" },
  { key: "custom", label: "Custom" },
];

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Resolve a preset to inclusive YYYY-MM-DD bounds (local date; week starts Monday). */
function presetRange(preset: Preset): { from: string; to: string } {
  const now = new Date();
  if (preset === "today") {
    const t = ymd(now);
    return { from: t, to: t };
  }
  if (preset === "week") {
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    return { from: ymd(monday), to: ymd(now) };
  }
  if (preset === "month") {
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: ymd(first), to: ymd(last) };
  }
  return { from: "", to: "" };
}

const formatDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString([], { dateStyle: "medium" });

export function StatsDashboard() {
  const [role, setRole] = useState<Role | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [bd, setBd] = useState("");

  const [preset, setPreset] = useState<Preset>("week");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const [data, setData] = useState<StatsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = role === "admin";

  const range = useMemo(
    () => (preset === "custom" ? { from: customFrom, to: customTo } : presetRange(preset)),
    [preset, customFrom, customTo],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await request<{ profile: { role: Role } }>("/api/auth/me");
        if (!active) return;
        const r = me.profile?.role ?? "business_developer";
        setRole(r);
        if (r === "admin") {
          const { users } = await request<{ users: AdminUser[] }>("/api/admin/users");
          if (active) setUsers(users);
        }
      } catch {
        if (active) setRole("business_developer");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (range.from) params.set("from", range.from);
      if (range.to) params.set("to", range.to);
      if (bd) params.set("bd", bd);
      setData(await request<StatsResult>(`/api/stats?${params.toString()}`));
    } catch (err) {
      setError(errorMessage(err, "Stats could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to, bd]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Assign each active domain a stable colour reused across both charts + legend.
  const colored: ChartDatum[] = useMemo(() => {
    const active = (data?.domains ?? []).filter((d) => d.count > 0);
    return active.map((d, i) => ({
      label: d.label,
      value: d.count,
      color: d.name === OTHER_KEY ? OTHER_COLOR : CHART_COLORS[i % CHART_COLORS.length],
    }));
  }, [data]);

  const totals = data?.totals;
  const generated = totals?.generated ?? 0;
  const firstLoad = loading && !data;

  return (
    <div>
      <PageHeader
        title="Stats"
        description={
          isAdmin
            ? "Resume generation (Job Applied) analytics across business developers."
            : "Your resume generation (Job Applied) analytics."
        }
        actions={
          <button type="button" className={buttonStyles.secondary} onClick={() => void load()} disabled={loading}>
            {loading ? <Spinner /> : null}
            Refresh
          </button>
        }
      />

      {/* Filters */}
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div>
          <span className={labelStyles}>Date range</span>
          <div className="inline-flex flex-wrap rounded-xl border border-zinc-200 p-0.5 dark:border-zinc-800">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setPreset(p.key)}
                aria-pressed={preset === p.key}
                className={cx(
                  "rounded-lg px-3 py-1.5 text-sm font-medium transition",
                  preset === p.key
                    ? "bg-indigo-600 text-white"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {preset === "custom" ? (
          <>
            <div className="w-36">
              <label htmlFor="stats-from" className={labelStyles}>From</label>
              <input id="stats-from" type="date" className={inputStyles} value={customFrom} max={customTo || undefined} onChange={(e) => setCustomFrom(e.target.value)} />
            </div>
            <div className="w-36">
              <label htmlFor="stats-to" className={labelStyles}>To</label>
              <input id="stats-to" type="date" className={inputStyles} value={customTo} min={customFrom || undefined} onChange={(e) => setCustomTo(e.target.value)} />
            </div>
          </>
        ) : null}

        {isAdmin ? (
          <div className="w-full sm:w-56">
            <label htmlFor="stats-bd" className={labelStyles}>Business developer</label>
            <select id="stats-bd" className={inputStyles} value={bd} onChange={(e) => setBd(e.target.value)}>
              <option value="">All business developers</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.username} ({ROLE_LABEL[u.role]})
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {data?.range.from || data?.range.to ? (
          <p className="ml-auto self-end text-sm text-zinc-500 dark:text-zinc-400">
            {data.range.from ? formatDate(data.range.from) : "Earliest"} – {data.range.to ? formatDate(data.range.to) : "Today"}
          </p>
        ) : null}
      </div>

      {error ? (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      ) : null}

      {firstLoad ? (
        <StatsSkeleton admin={isAdmin} />
      ) : (
        <div className={cx("space-y-5", loading && "opacity-60")}>
          {/* Summary cards */}
          <div className={cx("grid gap-4 sm:grid-cols-2", isAdmin ? "xl:grid-cols-4" : "lg:grid-cols-3")}>
            <StatCard label="Generated (Job Applied)" value={generated.toLocaleString()} accent />
            <StatCard
              label="Active Engineering Domains"
              value={totals?.activeDomains ?? 0}
            />
            <StatCard
              label="Top Engineering Domain"
              value={totals?.topDomain ? totals.topDomain.label : "—"}
            />
            {isAdmin ? (
              <StatCard
                label="Active Business Developers"
                value={totals?.activeBusinessDevelopers ?? 0}
                sub={bd ? "Selected developer" : "With activity in range"}
              />
            ) : null}
          </div>

          {generated === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-16 text-center dark:border-zinc-700 dark:bg-zinc-900">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">No resume generation in this period</p>
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Try a different date range{isAdmin ? " or business developer" : ""}.</p>
            </div>
          ) : (
            <>
              {/* Charts */}
              <div className="grid gap-4 xl:grid-cols-2">
                <Card title="Generated by engineering domain" description="Compare resume generation (Job Applied) across domains.">
                  <BarChart data={colored} />
                </Card>
                <Card title="Distribution across domains" description="Share of resume generation by engineering domain.">
                  <DoughnutChart data={colored} total={generated} />
                </Card>
              </div>

              {/* Full domain breakdown (every configured domain) */}
              <Card title="Engineering domain breakdown" description="Every configured engineering domain and its activity in the selected range.">
                <div className="overflow-x-auto [scrollbar-width:thin]">
                  <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                        <th scope="col" className="px-3 py-2.5 font-medium">Engineering Domain</th>
                        <th scope="col" className="px-3 py-2.5 font-medium">Generated (Job Applied)</th>
                        <th scope="col" className="px-3 py-2.5 font-medium">Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {(data?.domains ?? []).map((d) => (
                        <tr key={d.name} className="transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                          <td className="px-3 py-2.5 font-medium text-zinc-800 dark:text-zinc-200">{d.label}</td>
                          <td className="px-3 py-2.5 tabular-nums text-zinc-700 dark:text-zinc-300">{d.count.toLocaleString()}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${d.share}%` }} />
                              </div>
                              <span className="tabular-nums text-xs text-zinc-500 dark:text-zinc-400">{d.share}%</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}

          {isAdmin && data?.deleted ? <DeletedJobsCard deleted={data.deleted} /> : null}
        </div>
      )}
    </div>
  );
}

/**
 * Admin-only container for soft-deleted job statistics, kept visually and
 * numerically separate from the active metrics above.
 */
function DeletedJobsCard({ deleted }: { deleted: DeletedStats }) {
  return (
    <Card
      title="Soft-deleted jobs"
      description="Jobs deleted from Job History within the selected date range. Counted separately and excluded from all statistics above."
    >
      <div className="mb-4 flex items-baseline gap-2">
        <span className="text-3xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{deleted.total.toLocaleString()}</span>
        <span className="text-sm text-zinc-500 dark:text-zinc-400">{deleted.total === 1 ? "deleted job" : "deleted jobs"}</span>
      </div>

      {deleted.total === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">No soft-deleted jobs in this period.</p>
      ) : (
        <div className="overflow-x-auto [scrollbar-width:thin]">
          <table className="w-full min-w-[28rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                <th scope="col" className="px-3 py-2.5 font-medium">Engineering Domain</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Deleted Jobs</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {deleted.domains.map((d) => (
                <tr key={d.name} className="transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="px-3 py-2.5 font-medium text-zinc-800 dark:text-zinc-200">{d.label}</td>
                  <td className="px-3 py-2.5 tabular-nums text-zinc-700 dark:text-zinc-300">{d.count.toLocaleString()}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div className="h-full rounded-full bg-rose-500" style={{ width: `${d.share}%` }} />
                      </div>
                      <span className="tabular-nums text-xs text-zinc-500 dark:text-zinc-400">{d.share}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function StatsSkeleton({ admin }: { admin: boolean }) {
  return (
    <div className="space-y-5">
      <div className={cx("grid gap-4 sm:grid-cols-2", admin ? "xl:grid-cols-4" : "lg:grid-cols-3")}>
        {Array.from({ length: admin ? 4 : 3 }, (_, i) => (
          <div key={i} className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-8 w-16" />
            <Skeleton className="mt-2 h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="mt-4 h-40 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
