import "server-only";
import { nowIso, Prisma, prisma } from "@/lib/database/prisma";
import { notFound } from "@/lib/errors";
import { toRole } from "@/services/profiles/ProfileService";
import type { ProcessingStatus, RunViewer } from "@/types/processing";
import type { Role } from "@/types/profile";

/**
 * Id of the classification step whose output carries the job's category. Kept as
 * a literal (matching the step's own id) to avoid importing the step registry
 * module into this read-only query path and creating a load-time import cycle.
 */
const STACK_CLASSIFICATION_STEP_ID = "stack_classification";

/**
 * Read model for the Job History screen. Every run is kept as its own row (a new
 * run never replaces an older one), so this is the long-term history used for
 * review and future export. Isolation is enforced here, in the query: business
 * developers can only ever read their own runs; admins can read all and
 * optionally narrow to one owner.
 */

export const JOB_HISTORY_DEFAULT_PAGE_SIZE = 10;
export const JOB_HISTORY_MAX_PAGE_SIZE = 50;

export type JobHistorySort = "newest" | "oldest";

export interface JobHistoryCreatedBy {
  id: string;
  username: string;
  role: Role;
}

export interface JobHistoryRecord {
  /** The associated processing run id. */
  id: string;
  jobTitle: string;
  jobUrl: string;
  /** Engineering domain from the classification step ("" when not classified). */
  jobCategory: string;
  roleSpecialization: string;
  status: ProcessingStatus;
  experienceYears: number;
  /** Whether follow-up tracking is enabled for this job. */
  followUp: boolean;
  createdAt: string;
  updatedAt: string;
  /** The user who created the run; null only for legacy runs with no owner. */
  createdBy: JobHistoryCreatedBy | null;
}

export interface JobHistoryPage {
  records: JobHistoryRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface JobHistoryQuery {
  page?: number;
  pageSize?: number;
  /** Admin-only owner filter; ignored for business developers. */
  profileId?: string | null;
  sort?: JobHistorySort;
  /** Case-insensitive match against the job title. */
  search?: string;
  /** Exact engineering_domain value (as stored by the classification step). */
  domain?: string;
  /** Inclusive processed-date range, each as YYYY-MM-DD (UTC day boundaries). */
  from?: string;
  to?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Turn YYYY-MM-DD bounds into an ISO-8601 string range over createdAt (a UTC ISO column). */
function buildDateRange(from?: string, to?: string): { gte?: string; lte?: string } | null {
  const range: { gte?: string; lte?: string } = {};
  if (from && DATE_RE.test(from)) range.gte = `${from}T00:00:00.000Z`;
  if (to && DATE_RE.test(to)) range.lte = `${to}T23:59:59.999Z`;
  return range.gte || range.lte ? range : null;
}

/** Snake/space-separated domain value to Title Case, e.g. "full_stack_engineering" -> "Full Stack Engineering". */
function humanizeDomain(value: string): string {
  return value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Where-clause shared by the count and the page query, so totals match the rows. */
function buildWhere(viewer: RunViewer, query: JobHistoryQuery): Prisma.ProcessingRunWhereInput {
  // Soft-deleted jobs are never shown in the listing (they live only in the
  // admin deleted-jobs stats).
  const where: Prisma.ProcessingRunWhereInput = { isDeleted: false };

  // Role-based isolation. Business developers are always restricted to their own
  // runs; their supplied profileId is ignored so it cannot widen scope. Admins
  // see all runs, or one owner's runs when a filter is provided.
  if (viewer.role === "admin") {
    if (query.profileId) where.profileId = query.profileId;
  } else {
    where.profileId = viewer.id;
  }

  const search = query.search?.trim();
  if (search) where.jobTitle = { contains: search, mode: "insensitive" };

  const createdAt = buildDateRange(query.from, query.to);
  if (createdAt) where.createdAt = createdAt;

  // The engineering domain lives inside the classification step's stored JSON
  // output. Values are normalized snake_case keys written via JSON.stringify, so
  // a keyed exact-substring match (quotes included) selects the right runs.
  if (query.domain) {
    where.steps = {
      some: {
        stepId: STACK_CLASSIFICATION_STEP_ID,
        status: "completed",
        output: { contains: `"engineering_domain":${JSON.stringify(query.domain)}` },
      },
    };
  }

  return where;
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(Math.max(n, min), max);
}

/** Pull the category fields out of the stored (completed) classification output. */
function deriveClassification(output: string | null, status: string): { category: string; roleSpecialization: string } {
  if (status !== "completed" || !output) return { category: "", roleSpecialization: "" };
  try {
    const parsed = JSON.parse(output) as Record<string, unknown>;
    return {
      category: typeof parsed.engineering_domain === "string" ? parsed.engineering_domain : "",
      roleSpecialization: typeof parsed.role_specialization === "string" ? parsed.role_specialization : "",
    };
  } catch {
    return { category: "", roleSpecialization: "" };
  }
}

export async function listJobHistory(viewer: RunViewer, query: JobHistoryQuery): Promise<JobHistoryPage> {
  const page = clampInt(query.page, 1, 1, Number.MAX_SAFE_INTEGER);
  const pageSize = clampInt(query.pageSize, JOB_HISTORY_DEFAULT_PAGE_SIZE, 1, JOB_HISTORY_MAX_PAGE_SIZE);
  const orderDir = query.sort === "oldest" ? "asc" : "desc";

  const where = buildWhere(viewer, query);

  const total = await prisma.processingRun.count({ where });
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
  // Clamp an out-of-range page (e.g. after a filter shrinks the result set) to the last page.
  const safePage = totalPages === 0 ? 1 : Math.min(page, totalPages);

  const rows = await prisma.processingRun.findMany({
    where,
    orderBy: { createdAt: orderDir },
    skip: (safePage - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      jobTitle: true,
      jobUrl: true,
      status: true,
      experienceYears: true,
      followUp: true,
      createdAt: true,
      updatedAt: true,
      profile: { select: { id: true, username: true, role: true } },
      // Only the classification step's output is needed to derive the category.
      steps: {
        where: { stepId: STACK_CLASSIFICATION_STEP_ID },
        select: { output: true, status: true },
        take: 1,
      },
    },
  });

  const records: JobHistoryRecord[] = rows.map((row) => {
    const step = row.steps[0];
    const classification = deriveClassification(step?.output ?? null, step?.status ?? "");
    return {
      id: row.id,
      jobTitle: row.jobTitle,
      jobUrl: row.jobUrl,
      jobCategory: classification.category,
      roleSpecialization: classification.roleSpecialization,
      status: row.status as ProcessingStatus,
      experienceYears: row.experienceYears,
      followUp: row.followUp,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      createdBy: row.profile
        ? { id: row.profile.id, username: row.profile.username, role: toRole(row.profile.role) }
        : null,
    };
  });

  return { records, page: safePage, pageSize, total, totalPages };
}

export interface JobHistoryDomain {
  /** The raw stored engineering_domain value (used as the filter argument). */
  value: string;
  /** Human-friendly label for display. */
  label: string;
}

/**
 * Distinct engineering-domain values present in the viewer's runs, for the
 * filter dropdown. Scoped the same way as the listing: business developers see
 * only domains from their own runs; admins see all. Computed in the database
 * from the classification step's JSON output (no denormalized column needed).
 */
export async function listJobHistoryDomains(viewer: RunViewer): Promise<JobHistoryDomain[]> {
  const scope = viewer.role === "admin" ? Prisma.empty : Prisma.sql`AND r.profile_id = ${viewer.id}`;
  const rows = await prisma.$queryRaw<{ domain: string | null }[]>`
    SELECT DISTINCT (s.output::jsonb ->> 'engineering_domain') AS domain
    FROM step_runs s
    JOIN processing_runs r ON r.id = s.processing_id
    WHERE s.step_id = ${STACK_CLASSIFICATION_STEP_ID}
      AND s.status = 'completed'
      AND s.output IS NOT NULL
      AND left(s.output, 1) = '{'
      AND r.is_deleted = false
      ${scope}
    ORDER BY domain ASC
  `;
  return rows
    .map((r) => r.domain)
    .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
    .map((value) => ({ value, label: humanizeDomain(value) }));
}

/**
 * Soft-delete a job: flag it as deleted instead of removing the row, so the job
 * and its related records (follow-ups, steps, documents) are preserved. Scoped
 * like the listing — a business developer may only delete their own jobs, an
 * admin any; another owner's job is reported as "not found". Idempotent: a job
 * already deleted is left unchanged.
 */
export async function softDeleteJobHistory(viewer: RunViewer, id: string): Promise<void> {
  const run = await prisma.processingRun.findUnique({ where: { id }, select: { profileId: true, isDeleted: true } });
  if (!run) throw notFound("Job");
  if (viewer.role !== "admin" && run.profileId !== viewer.id) throw notFound("Job");
  if (run.isDeleted) return;
  const now = nowIso();
  await prisma.processingRun.update({ where: { id }, data: { isDeleted: true, deletedAt: now, updatedAt: now } });
}
