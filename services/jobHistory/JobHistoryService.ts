import "server-only";
import { prisma } from "@/lib/database/prisma";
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

  // Role-based isolation. Business developers are always restricted to their own
  // runs; their supplied profileId (if any) is ignored so it cannot widen scope.
  // Admins see all runs, or one owner's runs when a filter is provided.
  const where =
    viewer.role === "admin" ? (query.profileId ? { profileId: query.profileId } : {}) : { profileId: viewer.id };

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
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      createdBy: row.profile
        ? { id: row.profile.id, username: row.profile.username, role: toRole(row.profile.role) }
        : null,
    };
  });

  return { records, page: safePage, pageSize, total, totalPages };
}
