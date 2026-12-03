"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { Alert, Chip, Spinner, buttonStyles, cx, inputStyles, labelStyles } from "@/components/resume/ui";
import { JobHistoryTableSkeleton } from "@/components/ui/Skeleton";
import { errorMessage, request } from "@/lib/client/request";
import type { ProcessingStatus } from "@/types/processing";
import type { Role } from "@/types/profile";

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 350;

type Sort = "newest" | "oldest";

interface CreatedBy {
  id: string;
  username: string;
  role: Role;
}

interface JobHistoryRecord {
  id: string;
  jobTitle: string;
  jobUrl: string;
  jobCategory: string;
  roleSpecialization: string;
  status: ProcessingStatus;
  experienceYears: number;
  createdAt: string;
  updatedAt: string;
  createdBy: CreatedBy | null;
}

interface JobHistoryPage {
  records: JobHistoryRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

interface AdminUser {
  id: string;
  username: string;
  role: Role;
}

interface DomainOption {
  value: string;
  label: string;
}

const ROLE_LABEL: Record<Role, string> = { admin: "Admin", business_developer: "Business Developer" };

const STATUS_TONE: Record<ProcessingStatus, "neutral" | "success" | "warning" | "danger" | "accent"> = {
  pending: "neutral",
  running: "accent",
  completed: "success",
  failed: "danger",
};
const STATUS_LABEL: Record<ProcessingStatus, string> = {
  pending: "Pending",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
};

const formatDateTime = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

/** Snake/space-separated domain value to Title Case for display. */
function humanizeDomain(value: string): string {
  return value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function JobHistory() {
  const [role, setRole] = useState<Role | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [domains, setDomains] = useState<DomainOption[]>([]);

  // Filters.
  const [bd, setBd] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [domain, setDomain] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<JobHistoryPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = role === "admin";

  // Load the signed-in role (to decide whether the owner filter is shown), the
  // list of users (admins only, for that filter), and the domain filter options.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await request<{ profile: { role: Role } }>("/api/auth/me");
        if (!active) return;
        const r = me.profile?.role ?? "business_developer";
        setRole(r);
        const tasks: Promise<unknown>[] = [
          request<{ domains: DomainOption[] }>("/api/job-history/domains")
            .then(({ domains }) => active && setDomains(domains))
            .catch(() => {}),
        ];
        if (r === "admin") {
          tasks.push(
            request<{ users: AdminUser[] }>("/api/admin/users")
              .then(({ users }) => active && setUsers(users))
              .catch(() => {}),
          );
        }
        await Promise.all(tasks);
      } catch {
        // Data access stays scoped server-side; leave filters minimal on error.
        if (active) setRole("business_developer");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Debounce the search box so typing doesn't fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE), sort });
      if (bd) params.set("bd", bd);
      if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());
      if (domain) params.set("domain", domain);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      setData(await request<JobHistoryPage>(`/api/job-history?${params.toString()}`));
    } catch (err) {
      setError(errorMessage(err, "Job history could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [page, sort, bd, debouncedSearch, domain, from, to]);

  useEffect(() => {
    // Initial and dependency-driven loads from the API (an external system).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Filter setters all reset to the first page so paging stays consistent.
  function changeBd(value: string) {
    setBd(value);
    setPage(1);
  }
  function changeDomain(value: string) {
    setDomain(value);
    setPage(1);
  }
  function changeFrom(value: string) {
    setFrom(value);
    setPage(1);
  }
  function changeTo(value: string) {
    setTo(value);
    setPage(1);
  }
  function toggleSort() {
    setSort((s) => (s === "newest" ? "oldest" : "newest"));
    setPage(1);
  }
  function clearFilters() {
    setSearch("");
    setDomain("");
    setFrom("");
    setTo("");
    setBd("");
    setPage(1);
  }

  const anyFilterActive = Boolean(search || domain || from || to || bd);

  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const currentPage = data?.page ?? page;
  const firstLoad = loading && !data;

  const rangeStart = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = total === 0 ? 0 : rangeStart + (data?.records.length ?? 0) - 1;

  return (
    <div>
      <PageHeader
        title="Job History"
        description={
          isAdmin
            ? "Processing history across all business developers. Filter by user, domain, date, or job title."
            : "Your processing history — the jobs you have run, newest first."
        }
        actions={
          <button type="button" className={buttonStyles.secondary} onClick={() => void load()} disabled={loading}>
            {loading ? <Spinner /> : null}
            Refresh
          </button>
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-[12rem] flex-1">
          <label htmlFor="jh-search" className={labelStyles}>
            Search job
          </label>
          <input
            id="jh-search"
            type="search"
            className={inputStyles}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by job title…"
          />
        </div>

        <div className="w-full sm:w-52">
          <label htmlFor="jh-domain" className={labelStyles}>
            Engineering domain
          </label>
          <select id="jh-domain" className={inputStyles} value={domain} onChange={(e) => changeDomain(e.target.value)}>
            <option value="">All domains</option>
            {domains.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className="w-36">
          <label htmlFor="jh-from" className={labelStyles}>
            From
          </label>
          <input id="jh-from" type="date" className={inputStyles} value={from} max={to || undefined} onChange={(e) => changeFrom(e.target.value)} />
        </div>

        <div className="w-36">
          <label htmlFor="jh-to" className={labelStyles}>
            To
          </label>
          <input id="jh-to" type="date" className={inputStyles} value={to} min={from || undefined} onChange={(e) => changeTo(e.target.value)} />
        </div>

        {isAdmin ? (
          <div className="w-full sm:w-56">
            <label htmlFor="jh-bd" className={labelStyles}>
              Business developer
            </label>
            <select id="jh-bd" className={inputStyles} value={bd} onChange={(e) => changeBd(e.target.value)}>
              <option value="">All business developers</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.username} ({ROLE_LABEL[u.role]})
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {anyFilterActive ? (
          <button type="button" className={buttonStyles.ghost} onClick={clearFilters}>
            Clear filters
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      ) : null}

      {firstLoad ? (
        <JobHistoryTableSkeleton />
      ) : !data || data.records.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-16 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">No processed jobs found</p>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {anyFilterActive
              ? "No jobs match the current filters. Try clearing or widening them."
              : isAdmin
                ? "No jobs have been processed yet."
                : "Run a job from the Generate screen and it will appear here."}
          </p>
        </div>
      ) : (
        <div className={cx("rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900", loading && "opacity-60")}>
          <div className="h-[62vh] overflow-auto [scrollbar-width:thin]">
            <table className="w-full min-w-[48rem] border-collapse text-left text-sm">
              <thead className="sticky top-0 z-10 bg-white dark:bg-zinc-900">
                <tr className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500 shadow-[0_1px_0_0_#e4e4e7] dark:border-zinc-800 dark:text-zinc-400 dark:shadow-[0_1px_0_0_#27272a]">
                  <th scope="col" className="px-4 py-3 font-medium">Job</th>
                  <th scope="col" className="px-4 py-3 font-medium">Engineering Domain</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 font-medium">Experience</th>
                  {isAdmin ? <th scope="col" className="px-4 py-3 font-medium">Created by</th> : null}
                  <th scope="col" className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={toggleSort}
                      className="inline-flex items-center gap-1 font-medium uppercase tracking-wide hover:text-zinc-900 dark:hover:text-zinc-100"
                      title={sort === "newest" ? "Sorted newest first — click for oldest first" : "Sorted oldest first — click for newest first"}
                    >
                      Processed
                      <span aria-hidden>{sort === "newest" ? "↓" : "↑"}</span>
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">Run</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {data.records.map((r) => (
                  <tr key={r.id} className="align-top transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{r.jobTitle || "Untitled job"}</div>
                      {r.jobUrl ? (
                        <a
                          href={r.jobUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 inline-flex max-w-[16rem] items-center gap-1 truncate text-xs text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400"
                          title={r.jobUrl}
                        >
                          <span className="truncate">{r.jobUrl}</span>
                          <svg className="size-3 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                            <path d="M11 3a1 1 0 1 0 0 2h2.586l-6.293 6.293a1 1 0 1 0 1.414 1.414L15 6.414V9a1 1 0 1 0 2 0V4a1 1 0 0 0-1-1h-5Z" />
                            <path d="M5 5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-3a1 1 0 1 0-2 0v3H5V7h3a1 1 0 0 0 0-2H5Z" />
                          </svg>
                        </a>
                      ) : (
                        <div className="mt-0.5 text-xs text-zinc-400 dark:text-zinc-500">No URL</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {r.jobCategory ? (
                        <span className="text-zinc-800 dark:text-zinc-200">{humanizeDomain(r.jobCategory)}</span>
                      ) : (
                        <span className="text-zinc-400 dark:text-zinc-500">—</span>
                      )}
                      {r.roleSpecialization ? (
                        <div className="text-xs text-zinc-500 dark:text-zinc-400">{r.roleSpecialization}</div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <Chip tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Chip>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-zinc-700 dark:text-zinc-300">
                      {r.experienceYears > 0 ? `${r.experienceYears} yr` : <span className="text-zinc-400 dark:text-zinc-500">—</span>}
                    </td>
                    {isAdmin ? (
                      <td className="px-4 py-3">
                        {r.createdBy ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="text-zinc-800 dark:text-zinc-200">{r.createdBy.username}</span>
                            {r.createdBy.role === "admin" ? <Chip tone="accent">Admin</Chip> : null}
                          </span>
                        ) : (
                          <span className="text-zinc-400 dark:text-zinc-500">Unknown</span>
                        )}
                      </td>
                    ) : null}
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-600 dark:text-zinc-400">{formatDateTime(r.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400" title={r.id}>
                        {r.id.slice(0, 8)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-4 py-3 text-sm dark:border-zinc-800">
            <p className="text-zinc-500 dark:text-zinc-400">
              {total > 0 ? (
                <>
                  Showing <span className="font-medium text-zinc-700 dark:text-zinc-300">{rangeStart}–{rangeEnd}</span> of{" "}
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">{total}</span> {total === 1 ? "record" : "records"}
                </>
              ) : (
                "0 records"
              )}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={buttonStyles.secondary}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={loading || currentPage <= 1}
              >
                Previous
              </button>
              <span className="px-1 text-zinc-600 dark:text-zinc-300">
                Page {currentPage} of {Math.max(totalPages, 1)}
              </span>
              <button
                type="button"
                className={buttonStyles.secondary}
                onClick={() => setPage((p) => p + 1)}
                disabled={loading || currentPage >= totalPages}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
