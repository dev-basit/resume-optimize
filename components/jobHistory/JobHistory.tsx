"use client";

import { useCallback, useEffect, useState } from "react";
import { JobDocumentDownloads } from "@/components/followUp/JobDocumentDownloads";
import { PageHeader } from "@/components/layout/Sidebar";
import { Alert, Chip, Spinner, Toggle, buttonStyles, cx, inputStyles, labelStyles } from "@/components/resume/ui";
import { JobHistoryTableSkeleton } from "@/components/ui/Skeleton";
import { Modal } from "@/components/ui/Modal";
import { JobFollowUpModal } from "@/components/jobHistory/JobFollowUpModal";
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
  followUp: boolean;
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

const formatDate = (iso: string) => new Date(iso).toLocaleDateString([], { dateStyle: "medium" });
const formatTime = (iso: string) => new Date(iso).toLocaleTimeString([], { timeStyle: "short" });

/** Snake/space-separated domain value to Title Case for display. */
function humanizeDomain(value: string): string {
  return value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const JOB_LINK_MAX = 70;
const truncateUrl = (url: string) => (url.length > JOB_LINK_MAX ? `${url.slice(0, JOB_LINK_MAX)}...` : url);

/** Opens the Job Follow-up Details modal for a job. */
function DetailsButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Follow-up details for ${label}`}
      title="Follow-up details"
      className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-indigo-600 dark:hover:bg-zinc-800 dark:hover:text-indigo-400"
    >
      <svg className="size-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
        <path d="M11 3a1 1 0 1 0 0 2h2.586l-6.293 6.293a1 1 0 1 0 1.414 1.414L15 6.414V9a1 1 0 1 0 2 0V4a1 1 0 0 0-1-1h-5Z" />
        <path d="M5 5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-3a1 1 0 1 0-2 0v3H5V7h3a1 1 0 0 0 0-2H5Z" />
      </svg>
    </button>
  );
}

/** Copies the full job URL to the clipboard, with a brief confirmation. */
function CopyLinkButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be denied; the link text is still visible to copy manually.
    }
  }
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label="Copy job link"
      title={copied ? "Copied" : "Copy link"}
      className="shrink-0 rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
    >
      {copied ? (
        <svg
          className="size-4 text-emerald-600 dark:text-emerald-400"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden
        >
          <path
            fillRule="evenodd"
            d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0l-3.5-3.5a1 1 0 1 1 1.4-1.4l2.8 2.79 6.8-6.79a1 1 0 0 1 1.4 0Z"
            clipRule="evenodd"
          />
        </svg>
      ) : (
        <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
          <path d="M7 3a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H7Z" />
          <path d="M4 7a2 2 0 0 0-1 1.73V15a2 2 0 0 0 2 2h6a2 2 0 0 0 1.73-1H5a1 1 0 0 1-1-1V7Z" />
        </svg>
      )}
    </button>
  );
}

/** Danger (destructive) button, styled like the primary button but red. */
const dangerButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-60";

/** Trash button that requests soft-deletion of a job (via a confirmation modal). */
function DeleteButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Delete ${label}`}
      title="Delete job"
      className="rounded-lg p-1 text-zinc-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
    >
      <svg className="size-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
        <path
          fillRule="evenodd"
          d="M8.75 1a1 1 0 0 0-.96.73L7.42 3H4a1 1 0 0 0 0 2h.3l.74 10.4A2 2 0 0 0 7.04 17h5.92a2 2 0 0 0 2-1.6L15.7 5H16a1 1 0 1 0 0-2h-3.42l-.37-1.27A1 1 0 0 0 11.25 1h-2.5ZM9 7a.75.75 0 0 1 .75.75v5a.75.75 0 0 1-1.5 0v-5A.75.75 0 0 1 9 7Zm3 .75a.75.75 0 0 0-1.5 0v5a.75.75 0 0 0 1.5 0v-5Z"
          clipRule="evenodd"
        />
      </svg>
    </button>
  );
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

  // Follow-up: which job's details modal is open, and which rows have an
  // in-flight toggle request (so their switch is disabled meanwhile).
  const [followUpModal, setFollowUpModal] = useState<{ id: string; title: string } | null>(null);
  const [savingFollowUp, setSavingFollowUp] = useState<Set<string>>(() => new Set());

  // Soft-delete: the job pending confirmation, and whether its deletion is in flight.
  const [deleteTarget, setDeleteTarget] = useState<JobHistoryRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  // Persist a follow-up on/off change immediately, updating the row optimistically
  // and reverting if the request fails.
  async function toggleFollowUp(record: JobHistoryRecord) {
    const next = !record.followUp;
    const apply = (value: boolean) =>
      setData((d) =>
        d ? { ...d, records: d.records.map((r) => (r.id === record.id ? { ...r, followUp: value } : r)) } : d,
      );
    apply(next);
    setSavingFollowUp((s) => new Set(s).add(record.id));
    try {
      await request(`/api/job-history/${record.id}/follow-up`, { method: "PATCH", body: { followUp: next } });
    } catch (err) {
      apply(record.followUp);
      setError(errorMessage(err, "The follow-up setting could not be updated."));
    } finally {
      setSavingFollowUp((s) => {
        const copy = new Set(s);
        copy.delete(record.id);
        return copy;
      });
    }
  }

  // Soft-delete the confirmed job, then reload the current page so counts and
  // pagination stay correct.
  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await request(`/api/job-history/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(errorMessage(err, "The job could not be deleted."));
    } finally {
      setDeleting(false);
    }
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
          <input
            id="jh-from"
            type="date"
            className={inputStyles}
            value={from}
            max={to || undefined}
            onChange={(e) => changeFrom(e.target.value)}
          />
        </div>

        <div className="w-36">
          <label htmlFor="jh-to" className={labelStyles}>
            To
          </label>
          <input
            id="jh-to"
            type="date"
            className={inputStyles}
            value={to}
            min={from || undefined}
            onChange={(e) => changeTo(e.target.value)}
          />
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
        <div
          className={cx(
            "rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900",
            loading && "opacity-60",
          )}
        >
          <div className="h-[60vh] overflow-auto [scrollbar-width:thin]">
            <table className="w-full min-w-[64rem] border-collapse text-left text-sm">
              <thead className="sticky top-0 z-10 bg-white dark:bg-zinc-900">
                <tr className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500 shadow-[0_1px_0_0_#e4e4e7] dark:border-zinc-800 dark:text-zinc-400 dark:shadow-[0_1px_0_0_#27272a]">
                  <th scope="col" className="min-w-48 px-4 py-3 font-medium">
                    Job Title
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Job Link
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Engineering Domain
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Experience
                  </th>
                  {isAdmin ? (
                    <th scope="col" className="px-4 py-3 font-medium">
                      Created by
                    </th>
                  ) : null}
                  <th scope="col" className="px-4 py-3 font-medium">
                    <button
                      type="button"
                      onClick={toggleSort}
                      className="inline-flex items-center gap-1 font-medium uppercase tracking-wide hover:text-zinc-900 dark:hover:text-zinc-100"
                      title={
                        sort === "newest"
                          ? "Sorted newest first — click for oldest first"
                          : "Sorted oldest first — click for newest first"
                      }
                    >
                      Processed
                      <span aria-hidden>{sort === "newest" ? "↓" : "↑"}</span>
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Download
                  </th>
                  <th scope="col" className="min-w-[7rem] px-4 py-3 font-medium">
                    Follow Up
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Delete
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {data.records.map((r) => (
                  <tr key={r.id} className="align-top transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <p className="font-medium text-zinc-900 dark:text-zinc-100">{r.jobTitle || "Untitled job"}</p>
                        <DetailsButton
                          onClick={() => setFollowUpModal({ id: r.id, title: r.jobTitle })}
                          label={r.jobTitle || "Untitled job"}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {r.jobUrl ? (
                        <div className="flex items-start gap-1.5">
                          <a
                            href={r.jobUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="line-clamp-3 max-w-[16rem] break-all text-xs text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400"
                            title={r.jobUrl}
                          >
                            {truncateUrl(r.jobUrl)}
                          </a>
                          <CopyLinkButton url={r.jobUrl} />
                        </div>
                      ) : (
                        <span className="text-xs text-zinc-400 dark:text-zinc-500">No URL</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="max-w-[10rem] break-words">
                        {r.jobCategory ? (
                          <span className="text-zinc-800 dark:text-zinc-200">{humanizeDomain(r.jobCategory)}</span>
                        ) : (
                          <span className="text-zinc-400 dark:text-zinc-500">—</span>
                        )}
                        {r.roleSpecialization ? (
                          <div className="text-xs text-zinc-500 dark:text-zinc-400">{r.roleSpecialization}</div>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Chip tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Chip>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-zinc-700 dark:text-zinc-300">
                      {r.experienceYears > 0 ? (
                        `${r.experienceYears} yr`
                      ) : (
                        <span className="text-zinc-400 dark:text-zinc-500">—</span>
                      )}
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
                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                      <div className="whitespace-nowrap">{formatDate(r.createdAt)}</div>
                      <div className="whitespace-nowrap text-zinc-500 dark:text-zinc-400">
                        {formatTime(r.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <JobDocumentDownloads runId={r.id} />
                    </td>
                    <td className="px-4 py-3">
                      <Toggle
                        checked={r.followUp}
                        disabled={savingFollowUp.has(r.id)}
                        onChange={() => void toggleFollowUp(r)}
                        label={`Follow-up tracking for ${r.jobTitle || "this job"}`}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <DeleteButton onClick={() => setDeleteTarget(r)} label={r.jobTitle || "this job"} />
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
                  Showing{" "}
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    {rangeStart}–{rangeEnd}
                  </span>{" "}
                  of <span className="font-medium text-zinc-700 dark:text-zinc-300">{total}</span>{" "}
                  {total === 1 ? "record" : "records"}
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

      <JobFollowUpModal
        open={followUpModal !== null}
        jobHistoryId={followUpModal?.id ?? null}
        jobTitle={followUpModal?.title ?? ""}
        onClose={() => setFollowUpModal(null)}
      />

      <Modal
        open={deleteTarget !== null}
        title="Delete job?"
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        footer={
          <>
            <button
              type="button"
              className={buttonStyles.secondary}
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </button>
            <button type="button" className={dangerButton} onClick={() => void confirmDelete()} disabled={deleting}>
              {deleting ? <Spinner /> : null}
              Delete
            </button>
          </>
        }
      >
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Delete{" "}
          <span className="font-medium text-zinc-900 dark:text-zinc-100">{deleteTarget?.jobTitle || "this job"}</span>{" "}
          from Job History? It will be removed from the list but its record and follow-up data are preserved.
        </p>
      </Modal>
    </div>
  );
}
