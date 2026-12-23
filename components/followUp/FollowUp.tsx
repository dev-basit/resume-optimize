"use client";

import { Fragment, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/layout/Sidebar";
import { Alert, Chip, Spinner, buttonStyles, cx, inputStyles, labelStyles } from "@/components/resume/ui";
import { JobHistoryTableSkeleton } from "@/components/ui/Skeleton";
import { FollowUpContactsPanel } from "@/components/jobHistory/FollowUpContactsPanel";
import { JobDocumentDownloads } from "./JobDocumentDownloads";
import { errorMessage, request } from "@/lib/client/request";
import type { ProcessingStatus } from "@/types/processing";
import type { Role } from "@/types/profile";

const PAGE_SIZE = 10;

type Sort = "newest" | "oldest";

const SORT_KEY = "follow-up:sort";

/** Newest first by default; a saved choice wins. */
function readSort(): Sort {
  try {
    return localStorage.getItem(SORT_KEY) === "oldest" ? "oldest" : "newest";
  } catch {
    return "newest";
  }
}

function writeSort(sort: Sort) {
  try {
    localStorage.setItem(SORT_KEY, sort);
  } catch {
    // storage unavailable: the choice won't survive navigation
  }
}

const noopSubscribe = () => () => {};

/** The four follow-up tabs, in order. */
const TABS: { number: number; label: string }[] = [
  { number: 1, label: "First Follow-Up" },
  { number: 2, label: "Second Follow-Up" },
  { number: 3, label: "Third Follow-Up" },
  { number: 4, label: "Fourth Follow-Up" },
];

interface CreatedBy {
  id: string;
  username: string;
  role: Role;
}

/** Mirrors the Job History record shape (kept local, like JobHistory.tsx). */
interface FollowUpRecord {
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
  /** The saved follow-up message for the active tab's number ("" if none). */
  followUpMessage: string;
}

interface FollowUpQueuePage {
  records: FollowUpRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  counts: Record<number, number>;
}

/** Admin-only creator-role filter values. */
type UserType = "" | "admin" | "business_developer";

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
        <svg className="size-4 text-emerald-600 dark:text-emerald-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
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

const ChevronIcon = ({ open }: { open: boolean }) => (
  <svg className={cx("size-4 shrink-0 transition", open && "rotate-180")} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
    <path
      fillRule="evenodd"
      d="M5.22 7.22a.75.75 0 0 1 1.06 0L10 10.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 8.28a.75.75 0 0 1 0-1.06Z"
      clipRule="evenodd"
    />
  </svg>
);

/**
 * Copies the job's follow-up message for the active tab, preserving line breaks.
 * Shows a brief "Copied" confirmation; disabled (greyed) when no message is saved
 * yet. stopPropagation keeps a click from toggling the row's expansion.
 */
function CopyMessageButton({ message, label }: { message: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const empty = !message.trim();
  async function copy() {
    if (empty) return;
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be denied; nothing more to do.
    }
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void copy();
      }}
      disabled={empty}
      aria-label={empty ? `No ${label} saved yet` : copied ? `${label} copied` : `Copy ${label}`}
      title={empty ? "No follow-up message saved yet" : copied ? "Copied" : "Copy follow-up message"}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition",
        empty
          ? "cursor-not-allowed border-zinc-200 text-zinc-400 dark:border-zinc-800 dark:text-zinc-600"
          : copied
            ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
            : "border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800",
      )}
    >
      {copied ? (
        <>
          <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
            <path
              fillRule="evenodd"
              d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0l-3.5-3.5a1 1 0 1 1 1.4-1.4l2.8 2.79 6.8-6.79a1 1 0 0 1 1.4 0Z"
              clipRule="evenodd"
            />
          </svg>
          Copied
        </>
      ) : (
        <>
          <svg className="size-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
            <path d="M7 3a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H7Z" />
            <path d="M4 7a2 2 0 0 0-1 1.73V15a2 2 0 0 0 2 2h6a2 2 0 0 0 1.73-1H5a1 1 0 0 1-1-1V7Z" />
          </svg>
          Copy
        </>
      )}
    </button>
  );
}

export function FollowUp() {
  const [role, setRole] = useState<Role | null>(null);

  // Filters / view state.
  const [tab, setTab] = useState(1);
  const [userType, setUserType] = useState<UserType>("");
  // The saved sort is unknown (null) until hydrated, so the first load waits for it.
  const savedSort = useSyncExternalStore<Sort | null>(noopSubscribe, readSort, () => null);
  const [chosenSort, setChosenSort] = useState<Sort | null>(null);
  const sort = chosenSort ?? savedSort;
  const [page, setPage] = useState(1);

  const [data, setData] = useState<FollowUpQueuePage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // The single expanded row (only one open at a time).
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const isAdmin = role === "admin";

  // Resolve the signed-in role so the admin user-type filter is shown only to admins.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await request<{ profile: { role: Role } }>("/api/auth/me");
        if (active) setRole(me.profile?.role ?? "business_developer");
      } catch {
        if (active) setRole("business_developer");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const load = useCallback(
    async (silent = false) => {
      if (!sort) return;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ number: String(tab), page: String(page), sort });
        if (userType) params.set("userType", userType);
        const result = await request<FollowUpQueuePage>(`/api/follow-up?${params.toString()}`);
        setData(result);
        // A tab/filter/page change collapses any open detail; a silent refresh
        // (after a follow-up change) keeps it open if the job is still listed.
        if (!silent) setExpandedId(null);
      } catch (err) {
        setError(errorMessage(err, "Follow-ups could not be loaded."));
      } finally {
        setLoading(false);
      }
    },
    [tab, page, sort, userType],
  );

  useEffect(() => {
    // Loads from the API (an external system) on mount and when filters change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function changeTab(n: number) {
    setTab(n);
    setPage(1);
  }
  function changeUserType(value: UserType) {
    setUserType(value);
    setPage(1);
  }
  function changeSort(value: Sort) {
    setChosenSort(value);
    writeSort(value);
    setPage(1);
  }
  // Expand a row, collapsing any other; clicking the open row collapses it.
  function toggleExpand(id: string) {
    setExpandedId((cur) => (cur === id ? null : id));
  }

  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 0;
  const currentPage = data?.page ?? page;
  const counts = data?.counts ?? {};
  const firstLoad = loading && !data;
  const colSpan = isAdmin ? 9 : 8;

  const rangeStart = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = total === 0 ? 0 : rangeStart + (data?.records.length ?? 0) - 1;

  return (
    <div>
      <PageHeader
        title="Follow-Up"
        description={
          isAdmin
            ? "Jobs with a follow-up pending, across all users. Switch tabs for each follow-up stage. A job appears here only after you add a LinkedIn or email contact for it."
            : "Your jobs with a follow-up pending. Switch tabs for each follow-up stage. A job appears here only after you add a LinkedIn or email contact for it."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-56">
              <select
                aria-label="Sort by processed date"
                title="Sort by processed date"
                className={inputStyles}
                value={sort ?? "newest"}
                onChange={(e) => changeSort(e.target.value as Sort)}
              >
                <option value="newest">Descending (newest first)</option>
                <option value="oldest">Ascending (oldest first)</option>
              </select>
            </div>
            <button type="button" className={buttonStyles.secondary} onClick={() => void load()} disabled={loading}>
              {loading ? <Spinner /> : null}
              Refresh
            </button>
          </div>
        }
      />

      {/* Tabs — one per follow-up stage, with a pending count. */}
      <div className="mb-4 flex flex-wrap gap-1 border-b border-zinc-200 dark:border-zinc-800">
        {TABS.map((t) => {
          const active = tab === t.number;
          const count = counts[t.number] ?? 0;
          return (
            <button
              key={t.number}
              type="button"
              onClick={() => changeTab(t.number)}
              aria-current={active ? "page" : undefined}
              className={cx(
                "-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition",
                active
                  ? "border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400"
                  : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200",
              )}
            >
              {t.label}
              {count > 0 ? (
                <span className="ml-2 rounded-full bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {isAdmin ? (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-56">
            <label htmlFor="fu-user-type" className={labelStyles}>
              User type
            </label>
            <select
              id="fu-user-type"
              className={inputStyles}
              value={userType}
              onChange={(e) => changeUserType(e.target.value as UserType)}
            >
              <option value="">All user types</option>
              <option value="admin">Admins</option>
              <option value="business_developer">Business Developers</option>
            </select>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      ) : null}

      {firstLoad ? (
        <JobHistoryTableSkeleton />
      ) : !data || data.records.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-16 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">No pending follow-ups</p>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            No jobs need a {TABS[tab - 1]?.label.toLowerCase()} right now.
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
                  <th scope="col" className="min-w-32 px-4 py-3 font-medium">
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
                      onClick={() => changeSort(sort === "oldest" ? "newest" : "oldest")}
                      className="inline-flex items-center gap-1 font-medium uppercase tracking-wide hover:text-zinc-900 dark:hover:text-zinc-100"
                      title={
                        sort === "oldest"
                          ? "Sorted oldest first — click for newest first"
                          : "Sorted newest first — click for oldest first"
                      }
                    >
                      Processed
                      <span aria-hidden>{sort === "oldest" ? "↑" : "↓"}</span>
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Follow-Up Message
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Download
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {data.records.map((r) => {
                  const open = expandedId === r.id;
                  return (
                    <Fragment key={r.id}>
                      <tr
                        onClick={() => toggleExpand(r.id)}
                        aria-expanded={open}
                        className={cx(
                          "cursor-pointer align-top transition",
                          open ? "bg-indigo-50/60 dark:bg-indigo-950/30" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/40",
                        )}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 text-zinc-400">
                            <ChevronIcon open={open} />
                            <p className="max-w-[17rem] break-words font-medium text-zinc-900 dark:text-zinc-100">
                              {r.jobTitle || "Untitled job"}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {r.jobUrl ? (
                            <div className="flex items-start gap-1.5" onClick={(e) => e.stopPropagation()}>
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
                          <div className="whitespace-nowrap text-zinc-500 dark:text-zinc-400">{formatTime(r.createdAt)}</div>
                        </td>
                        <td className="px-4 py-3">
                          <CopyMessageButton message={r.followUpMessage} label={`${TABS[tab - 1]?.label ?? "follow-up"} message`} />
                        </td>
                        <td className="px-4 py-3">
                          <JobDocumentDownloads runId={r.id} />
                        </td>
                      </tr>
                      {open ? (
                        <tr className="bg-zinc-50/60 dark:bg-zinc-900/40">
                          <td colSpan={colSpan} className="px-4 py-4">
                            <FollowUpContactsPanel
                              jobHistoryId={r.id}
                              active
                              layout="split"
                              onChange={() => void load(true)}
                            />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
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
                  {total === 1 ? "job" : "jobs"}
                </>
              ) : (
                "0 jobs"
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
