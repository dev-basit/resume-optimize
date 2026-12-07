import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { nowIso, prisma } from "@/lib/database/prisma";
import { AppError, notFound } from "@/lib/errors";
import { getFollowUpIntervals } from "@/services/settings/FollowUpSettingsService";
import type {
  ConnectionStatus,
  FollowUpContact,
  FollowUpTrack,
  FollowUpType,
  JobFollowUpDetails,
  PersonJob,
} from "@/types/jobFollowUp";
import type { RunViewer } from "@/types/processing";

/**
 * Follow-up tracking for a job (a processing run). A job carries a master
 * `followUp` switch; when it is off, no contact or attempt may be created,
 * edited, or deleted — existing records are preserved and still readable. This
 * is enforced here in the service (not just the UI), so the same rule applies to
 * direct API calls.
 *
 * Access is scoped exactly like the Job History listing: a business developer
 * may only touch their own runs; an admin may touch any. A run owned by someone
 * else is reported as "not found" so its existence is not revealed. The check is
 * a small direct query (the same shape as ProcessingService.assertRunAccess)
 * rather than importing that module, keeping this write path off the heavy
 * processing-pipeline import graph — the same reason JobHistoryService stays
 * self-contained.
 */

const MAX_URL = 2000;
const MAX_EMAIL = 320;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const FOLLOW_UP_NUMBERS = [1, 2, 3, 4] as const;

function followUpDisabled(): AppError {
  return new AppError(
    "FOLLOW_UP_DISABLED",
    "Follow-ups are disabled for this job. Turn the Follow Up toggle on to make changes.",
    409,
  );
}

interface JobAccess {
  profileId: string | null;
  followUp: boolean;
  jobTitle: string;
  jobUrl: string;
}

/** Resolve a job the viewer may access, or throw 404. Does not check the switch. */
async function assertJobAccess(viewer: RunViewer, jobHistoryId: string): Promise<JobAccess> {
  const run = await prisma.processingRun.findUnique({
    where: { id: jobHistoryId },
    select: { profileId: true, followUp: true, jobTitle: true, jobUrl: true },
  });
  if (!run) throw notFound("Job");
  if (viewer.role !== "admin" && run.profileId !== viewer.id) throw notFound("Job");
  return run;
}

/** As above, but also require the master follow-up switch to be on (for writes). */
async function assertWritable(viewer: RunViewer, jobHistoryId: string): Promise<JobAccess> {
  const run = await assertJobAccess(viewer, jobHistoryId);
  if (!run.followUp) throw followUpDisabled();
  return run;
}

/** Load a contact and confirm it belongs to the given job, or throw 404. */
async function getContactInJob(jobHistoryId: string, contactId: string) {
  const contact = await prisma.jobFollowUp.findUnique({ where: { id: contactId } });
  if (!contact || contact.jobHistoryId !== jobHistoryId) throw notFound("Follow-up contact");
  return contact;
}

type ContactRow = Awaited<ReturnType<typeof getContactInJob>>;
type TrackRow = { id: string; jobHistoryId: string; jobFollowUpId: string; followUpNumber: number; followUpDate: string; createdAt: string; updatedAt: string };

function toTrack(row: TrackRow): FollowUpTrack {
  return {
    id: row.id,
    jobHistoryId: row.jobHistoryId,
    jobFollowUpId: row.jobFollowUpId,
    followUpNumber: row.followUpNumber,
    followUpDate: row.followUpDate,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toContact(row: ContactRow, tracks: TrackRow[] = []): FollowUpContact {
  return {
    id: row.id,
    jobHistoryId: row.jobHistoryId,
    type: row.type as FollowUpType,
    profileUrl: row.profileUrl,
    email: row.email,
    connectionStatus: row.connectionStatus as ConnectionStatus | null,
    personJob: row.personJob as PersonJob,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tracks: tracks.map(toTrack).sort((a, b) => a.followUpNumber - b.followUpNumber),
  };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const ContactBodySchema = z.object({
  type: z.enum(["LINKEDIN_MESSAGE", "EMAIL"]).optional(),
  profileUrl: z.string().trim().max(MAX_URL, "Profile URL is too long.").nullish(),
  email: z.string().trim().max(MAX_EMAIL, "Email is too long.").nullish(),
  connectionStatus: z.enum(["PENDING", "ACCEPTED"]).nullish(),
  personJob: z.enum(["RECRUITER", "EMPLOYEE"]).nullish(),
});

interface NormalizedContact {
  profileUrl: string | null;
  email: string | null;
  connectionStatus: ConnectionStatus | null;
  personJob: PersonJob;
}

function fail(message: string, field: string): never {
  throw new AppError("VALIDATION_ERROR", message, 400, { [field]: message });
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validate a contact body against its (fixed) type, returning the exact columns
 * to store. LinkedIn contacts keep a profile URL + connection status and no
 * email; email contacts keep an email and nothing LinkedIn-specific.
 */
function validateContact(type: FollowUpType, raw: unknown): NormalizedContact {
  const parsed = ContactBodySchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    fail(issue?.message ?? "Invalid contact.", String(issue?.path[0] ?? "form"));
  }
  const body = parsed.data;
  const personJob: PersonJob = body.personJob ?? "RECRUITER";

  if (type === "LINKEDIN_MESSAGE") {
    const profileUrl = (body.profileUrl ?? "").trim();
    if (!profileUrl) fail("Profile URL is required.", "profileUrl");
    if (!isHttpUrl(profileUrl)) fail("Enter a valid URL starting with http:// or https://.", "profileUrl");
    const connectionStatus = body.connectionStatus ?? "PENDING";
    return { profileUrl, email: null, connectionStatus, personJob };
  }

  const email = (body.email ?? "").trim();
  if (!email) fail("Email is required.", "email");
  if (!EMAIL_RE.test(email)) fail("Enter a valid email address.", "email");
  return { profileUrl: null, email, connectionStatus: null, personJob };
}

function validateType(raw: unknown): FollowUpType {
  const type = (raw as { type?: unknown })?.type;
  if (type !== "LINKEDIN_MESSAGE" && type !== "EMAIL") {
    fail("Choose a contact type (LinkedIn message or email).", "type");
  }
  return type;
}

function validateFollowUpNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 4) {
    fail("Follow-up number must be 1, 2, 3, or 4.", "followUpNumber");
  }
  return n;
}

function validateFollowUpDate(raw: unknown): string {
  const date = (raw as { followUpDate?: unknown })?.followUpDate;
  if (typeof date !== "string" || !DATE_RE.test(date.trim()) || Number.isNaN(Date.parse(date.trim()))) {
    fail("Enter a valid follow-up date.", "followUpDate");
  }
  return date.trim();
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

/** The full modal payload: the job's switch plus every contact and its attempts. */
export async function getJobFollowUpDetails(viewer: RunViewer, jobHistoryId: string): Promise<JobFollowUpDetails> {
  const run = await assertJobAccess(viewer, jobHistoryId);
  const [contacts, followUpIntervals] = await Promise.all([
    prisma.jobFollowUp.findMany({ where: { jobHistoryId }, orderBy: { createdAt: "asc" }, include: { tracks: true } }),
    getFollowUpIntervals(),
  ]);
  return {
    jobHistoryId,
    jobTitle: run.jobTitle,
    jobUrl: run.jobUrl,
    followUp: run.followUp,
    followUpIntervals,
    contacts: contacts.map((c) => toContact(c, c.tracks)),
  };
}

// ---------------------------------------------------------------------------
// Master switch
// ---------------------------------------------------------------------------

/** Turn follow-up tracking on/off for a job. Preserves all existing records. */
export async function setJobFollowUpEnabled(
  viewer: RunViewer,
  jobHistoryId: string,
  enabled: boolean,
): Promise<{ followUp: boolean }> {
  await assertJobAccess(viewer, jobHistoryId);
  const updated = await prisma.processingRun.update({
    where: { id: jobHistoryId },
    data: { followUp: enabled, updatedAt: nowIso() },
    select: { followUp: true },
  });
  return { followUp: updated.followUp };
}

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------

export async function createFollowUpContact(
  viewer: RunViewer,
  jobHistoryId: string,
  raw: unknown,
): Promise<FollowUpContact> {
  await assertWritable(viewer, jobHistoryId);
  const type = validateType(raw);
  const input = validateContact(type, raw);
  const now = nowIso();
  const created = await prisma.jobFollowUp.create({
    data: {
      id: randomUUID(),
      jobHistoryId,
      type,
      profileUrl: input.profileUrl,
      email: input.email,
      connectionStatus: input.connectionStatus,
      personJob: input.personJob,
      createdAt: now,
      updatedAt: now,
    },
  });
  return toContact(created);
}

export async function updateFollowUpContact(
  viewer: RunViewer,
  jobHistoryId: string,
  contactId: string,
  raw: unknown,
): Promise<FollowUpContact> {
  await assertWritable(viewer, jobHistoryId);
  const existing = await getContactInJob(jobHistoryId, contactId);
  // Type is fixed at creation; validate against the stored type.
  const input = validateContact(existing.type as FollowUpType, raw);
  const updated = await prisma.jobFollowUp.update({
    where: { id: contactId },
    data: {
      profileUrl: input.profileUrl,
      email: input.email,
      connectionStatus: input.connectionStatus,
      personJob: input.personJob,
      updatedAt: nowIso(),
    },
    include: { tracks: true },
  });
  return toContact(updated, updated.tracks);
}

export async function deleteFollowUpContact(
  viewer: RunViewer,
  jobHistoryId: string,
  contactId: string,
): Promise<void> {
  await assertWritable(viewer, jobHistoryId);
  await getContactInJob(jobHistoryId, contactId);
  // Tracks cascade via the FK.
  await prisma.jobFollowUp.delete({ where: { id: contactId } });
}

// ---------------------------------------------------------------------------
// Follow-up attempts (tracks)
// ---------------------------------------------------------------------------

/**
 * Set (create or replace) the attempt with the given number for a contact. The
 * attempt number keys the record, so a contact has at most one row per number.
 */
export async function upsertFollowUpTrack(
  viewer: RunViewer,
  jobHistoryId: string,
  contactId: string,
  followUpNumber: number,
  raw: unknown,
): Promise<FollowUpTrack> {
  await assertWritable(viewer, jobHistoryId);
  await getContactInJob(jobHistoryId, contactId);
  const number = validateFollowUpNumber(followUpNumber);
  const followUpDate = validateFollowUpDate(raw);
  const now = nowIso();
  const track = await prisma.jobFollowUpTrack.upsert({
    where: { jobFollowUpId_followUpNumber: { jobFollowUpId: contactId, followUpNumber: number } },
    create: {
      id: randomUUID(),
      jobHistoryId,
      jobFollowUpId: contactId,
      followUpNumber: number,
      followUpDate,
      createdAt: now,
      updatedAt: now,
    },
    update: { followUpDate, updatedAt: now },
  });
  return toTrack(track);
}

/** Clear the attempt with the given number for a contact (no error if absent). */
export async function deleteFollowUpTrack(
  viewer: RunViewer,
  jobHistoryId: string,
  contactId: string,
  followUpNumber: number,
): Promise<void> {
  await assertWritable(viewer, jobHistoryId);
  await getContactInJob(jobHistoryId, contactId);
  const number = validateFollowUpNumber(followUpNumber);
  await prisma.jobFollowUpTrack.deleteMany({ where: { jobFollowUpId: contactId, followUpNumber: number } });
}
