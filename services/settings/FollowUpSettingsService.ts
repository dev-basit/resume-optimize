import "server-only";
import { nowIso, prisma } from "@/lib/database/prisma";
import { AppError } from "@/lib/errors";

/**
 * Admin-configurable follow-up intervals (in days), stored in
 * `follow_up_settings` (one row per follow-up number 1..4). Used to schedule
 * each follow-up from an attempt date in the Job Details modal. Read fresh so
 * changes take effect without a restart. Missing rows fall back to the defaults.
 */

export const FOLLOW_UP_COUNT = 4;
export const MIN_FOLLOW_UP_DAYS = 1;
export const MAX_FOLLOW_UP_DAYS = 20;

/** Default interval (days) for each follow-up number. */
export const FOLLOW_UP_DEFAULT_DAYS: Record<number, number> = { 1: 1, 2: 4, 3: 10, 4: 16 };

export interface FollowUpSetting {
  followUpNumber: number;
  days: number;
}

/** All four settings, in order, with defaults filled in for any missing rows. */
export async function listFollowUpSettings(): Promise<FollowUpSetting[]> {
  const rows = await prisma.followUpSetting.findMany({ select: { followUpNumber: true, days: true } });
  const byNum = new Map(rows.map((r) => [r.followUpNumber, r.days]));
  return Array.from({ length: FOLLOW_UP_COUNT }, (_, i) => {
    const n = i + 1;
    return { followUpNumber: n, days: byNum.get(n) ?? FOLLOW_UP_DEFAULT_DAYS[n] };
  });
}

/** The four intervals as an ordered array [FU1, FU2, FU3, FU4], for date math. */
export async function getFollowUpIntervals(): Promise<number[]> {
  return (await listFollowUpSettings()).map((s) => s.days);
}

/** Admin save: validate (whole number 1..20) and upsert each follow-up interval. */
export async function updateFollowUpSettings(raw: unknown): Promise<FollowUpSetting[]> {
  const input = ((raw as { settings?: unknown } | null)?.settings ?? {}) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  const validated: FollowUpSetting[] = [];

  for (let n = 1; n <= FOLLOW_UP_COUNT; n++) {
    const value = input[String(n)];
    const days = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(days) || days < MIN_FOLLOW_UP_DAYS || days > MAX_FOLLOW_UP_DAYS) {
      fields[String(n)] = `Enter a whole number between ${MIN_FOLLOW_UP_DAYS} and ${MAX_FOLLOW_UP_DAYS}.`;
    } else {
      validated.push({ followUpNumber: n, days });
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError("VALIDATION_ERROR", "Fix the highlighted follow-up values.", 400, fields);
  }

  const now = nowIso();
  await prisma.$transaction(
    validated.map((v) =>
      prisma.followUpSetting.upsert({
        where: { followUpNumber: v.followUpNumber },
        create: { followUpNumber: v.followUpNumber, days: v.days, createdAt: now, updatedAt: now },
        update: { days: v.days, updatedAt: now },
      }),
    ),
  );
  return listFollowUpSettings();
}
