import "server-only";
import { Prisma, prisma } from "@/lib/database/prisma";
import { toRole } from "@/services/profiles/ProfileService";
import { getFollowUpIntervals } from "@/services/settings/FollowUpSettingsService";
import type { ProcessingStatus, RunViewer } from "@/types/processing";
import type { Role } from "@/types/profile";
import type { JobHistoryRecord } from "./JobHistoryService";

/**
 * Read model for the Follow-Up screen. It lists jobs whose Nth follow-up is
 * currently pending, grouped into the four follow-up tabs. A job's follow-ups
 * are tracked per contact (JobFollowUp) as attempts 1..4 (JobFollowUpTrack); a
 * contact's "next" follow-up is the lowest attempt number it has not yet
 * recorded — the same rule the Job History follow-up modal uses. A job is
 * pending for tab N when at least one of its contacts' next follow-up is N, so a
 * job with contacts at different stages can appear under more than one tab.
 *
 * LinkedIn contacts only count once their connection is accepted. The exception
 * is a job whose contacts are all pending LinkedIn connections (no email): it
 * moves through the stages by date, using the configured follow-up intervals.
 *
 * Scope mirrors JobHistoryService exactly: a business developer only ever sees
 * their own jobs; an admin sees all, and may narrow by creator role (user type).
 * Only jobs with the master follow-up switch on and at least one contact count.
 */

/** Id of the classification step whose output carries the job's category. Kept
 *  as a literal (as in JobHistoryService) to avoid importing the step registry. */
const STACK_CLASSIFICATION_STEP_ID = "stack_classification";

export const FOLLOW_UP_NUMBERS = [1, 2, 3, 4] as const;
export const FOLLOW_UP_QUEUE_PAGE_SIZE = 10;
export const FOLLOW_UP_QUEUE_MAX_PAGE_SIZE = 50;

export type FollowUpSort = "newest" | "oldest";

export interface FollowUpQueueQuery {
  /** The active tab: which follow-up (1..4) must be pending. */
  followUpNumber: number;
  /** Admin-only creator-role filter ("admin" | "business_developer"); ignored for BDs. */
  userType?: Role | null;
  sort?: FollowUpSort;
  page?: number;
  pageSize?: number;
}

/** A queue row plus the saved follow-up message for the active tab's number. */
export interface FollowUpQueueRecord extends JobHistoryRecord {
  /** The job's saved message for this tab's follow-up number ("" if none). */
  followUpMessage: string;
}

export interface FollowUpQueuePage {
  records: FollowUpQueueRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  /** Pending job count per follow-up number (1..4), for the tab badges. */
  counts: Record<number, number>;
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

/** The lowest attempt number (1..4) not yet recorded for a contact, or null if all done. */
function nextPending(trackNumbers: number[]): number | null {
  const have = new Set(trackNumbers);
  for (const n of FOLLOW_UP_NUMBERS) if (!have.has(n)) return n;
  return null;
}

interface QueueContact {
  type: string;
  connectionStatus: string | null;
  createdAt: string;
  tracks: { followUpNumber: number; followUpDate: string }[];
}

/** Add `days` to a YYYY-MM-DD date in UTC, as the follow-up contacts panel does. */
function addDaysYmd(ymd: string, days: number): string {
  const date = new Date(`${ymd}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The stage of a pending LinkedIn contact on a job with nothing else to follow
 * up. Each stage is scheduled its configured interval after the previous one
 * (the recorded attempt date if there is one, otherwise the previous scheduled
 * date, starting from the day the contact was added). The contact stays in a
 * stage through its scheduled date, and has none left once the last has passed.
 */
function scheduledStage(contact: QueueContact, intervals: number[], today: string): number | null {
  const attemptDates = new Map(contact.tracks.map((t) => [t.followUpNumber, t.followUpDate]));
  let previous = contact.createdAt.slice(0, 10);
  for (const n of FOLLOW_UP_NUMBERS) {
    const attempted = attemptDates.get(n);
    if (attempted) {
      previous = attempted;
      continue;
    }
    const scheduled = addDaysYmd(previous, intervals[n - 1]);
    if (today <= scheduled) return n;
    previous = scheduled;
  }
  return null;
}

/** Follow-up numbers (1..4) currently pending for a job: the union of each
 *  eligible contact's next not-yet-recorded attempt. A contact with all four
 *  recorded contributes nothing, nor does a LinkedIn contact that has not
 *  accepted — unless the job has only such contacts (see scheduledStage). */
function pendingNumbersForJob(contacts: QueueContact[], intervals: number[], today: string): Set<number> {
  const eligible = contacts.filter((c) => c.type !== "LINKEDIN_MESSAGE" || c.connectionStatus === "ACCEPTED");
  const stages =
    eligible.length > 0
      ? eligible.map((c) => nextPending(c.tracks.map((t) => t.followUpNumber)))
      : contacts.map((c) => scheduledStage(c, intervals, today));
  return new Set(stages.filter((n) => n !== null));
}

export async function getFollowUpQueue(viewer: RunViewer, query: FollowUpQueueQuery): Promise<FollowUpQueuePage> {
  const followUpNumber = (FOLLOW_UP_NUMBERS as readonly number[]).includes(query.followUpNumber)
    ? query.followUpNumber
    : 1;
  const page = clampInt(query.page, 1, 1, Number.MAX_SAFE_INTEGER);
  const pageSize = clampInt(query.pageSize, FOLLOW_UP_QUEUE_PAGE_SIZE, 1, FOLLOW_UP_QUEUE_MAX_PAGE_SIZE);
  const orderDir = query.sort === "oldest" ? "asc" : "desc";

  // Only jobs with follow-ups enabled and at least one contact can be pending.
  const where: Prisma.ProcessingRunWhereInput = {
    isDeleted: false,
    followUp: true,
    followUps: { some: {} },
  };
  // Role isolation, identical to JobHistoryService. Admins may narrow by creator
  // role (user type); a business developer is always restricted to their own jobs.
  if (viewer.role === "admin") {
    if (query.userType) where.profile = { role: query.userType };
  } else {
    where.profileId = viewer.id;
  }

  const intervals = await getFollowUpIntervals();
  const rows = await prisma.processingRun.findMany({
    where,
    orderBy: { createdAt: orderDir },
    select: {
      id: true,
      jobTitle: true,
      jobUrl: true,
      status: true,
      experienceYears: true,
      followUp: true,
      createdAt: true,
      updatedAt: true,
      firstFollowUp: true,
      secondFollowUp: true,
      thirdFollowUp: true,
      fourthFollowUp: true,
      profile: { select: { id: true, username: true, role: true } },
      // Each contact's eligibility and recorded attempts decide which follow-up is next.
      followUps: {
        select: {
          type: true,
          connectionStatus: true,
          createdAt: true,
          tracks: { select: { followUpNumber: true, followUpDate: true } },
        },
      },
      // Only the classification step's output is needed to derive the category.
      steps: {
        where: { stepId: STACK_CLASSIFICATION_STEP_ID },
        select: { output: true, status: true },
        take: 1,
      },
    },
  });

  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const today = new Date().toISOString().slice(0, 10);
  const matching: typeof rows = [];
  for (const row of rows) {
    const pending = pendingNumbersForJob(row.followUps, intervals, today);
    for (const n of FOLLOW_UP_NUMBERS) if (pending.has(n)) counts[n] += 1;
    if (pending.has(followUpNumber)) matching.push(row);
  }

  const total = matching.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
  const safePage = totalPages === 0 ? 1 : Math.min(page, totalPages);
  const pageRows = matching.slice((safePage - 1) * pageSize, (safePage - 1) * pageSize + pageSize);

  // The saved message for this tab's follow-up number (1..4), per job.
  const messageByNumber = (row: (typeof pageRows)[number]): string =>
    [row.firstFollowUp, row.secondFollowUp, row.thirdFollowUp, row.fourthFollowUp][followUpNumber - 1] ?? "";

  const records: FollowUpQueueRecord[] = pageRows.map((row) => {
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
      followUpMessage: messageByNumber(row),
    };
  });

  return { records, page: safePage, pageSize, total, totalPages, counts };
}
