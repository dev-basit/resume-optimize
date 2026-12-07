import "server-only";
import { Prisma, prisma } from "@/lib/database/prisma";
import { normalizeDomainKey } from "@/services/domains/EngineeringDomainService";
import type { RunViewer } from "@/types/processing";

/**
 * Analytics for the Stats dashboard. The unit of measurement is a resume
 * generation — a processing run that produced a tailored resume document — which
 * the product treats as one "job applied". Each run is counted once and grouped
 * by the engineering domain assigned during classification (Step 2). Isolation
 * matches the rest of the app: business developers only ever see their own runs;
 * admins see all, or one owner's runs when a filter is supplied. Everything is
 * computed with database aggregation, scoped by the signed-in session.
 */

const STACK_CLASSIFICATION_STEP_ID = "stack_classification";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const OTHER_KEY = "__other__";

export interface StatsQuery {
  /** Inclusive processed-date range, each as YYYY-MM-DD (UTC day boundaries). */
  from?: string;
  to?: string;
  /** Admin-only owner filter; ignored for business developers. */
  profileId?: string | null;
}

export interface DomainStat {
  name: string;
  label: string;
  count: number;
  /** Percentage of total generated (0–100, one decimal). */
  share: number;
}

/**
 * Soft-deleted job analytics, shown in a separate admin-only container and kept
 * entirely apart from the active totals/charts above. Null for business
 * developers. `total` is the number of soft-deleted jobs in scope; `domains` is
 * their breakdown by engineering domain (unclassified jobs fall into "Other").
 */
export interface DeletedStats {
  total: number;
  domains: DomainStat[];
}

export interface StatsResult {
  range: { from: string | null; to: string | null };
  totals: {
    generated: number;
    activeDomains: number;
    totalDomains: number;
    topDomain: { label: string; count: number } | null;
    /** Distinct owners with activity (admins only; null for business developers). */
    activeBusinessDevelopers: number | null;
  };
  domains: DomainStat[];
  /** Soft-deleted job stats (admins only; null for business developers). */
  deleted: DeletedStats | null;
}

function humanizeDomain(value: string): string {
  return value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Ownership WHERE fragment, applied from the session-derived viewer — never from
 * a client-trusted id. Business developers are locked to their own runs; admins
 * see all, or one owner when a filter is supplied. Returns null when no owner
 * restriction applies (admin, no filter).
 */
function ownerFrag(viewer: RunViewer, query: StatsQuery): Prisma.Sql | null {
  if (viewer.role === "admin") {
    return query.profileId ? Prisma.sql`AND r.profile_id = ${query.profileId}` : null;
  }
  return Prisma.sql`AND r.profile_id = ${viewer.id}`;
}

/** Processed-date (created_at) range fragments, as inclusive UTC day boundaries. */
function dateFrags(query: StatsQuery): Prisma.Sql[] {
  const frags: Prisma.Sql[] = [];
  if (query.from && DATE_RE.test(query.from)) frags.push(Prisma.sql`AND r.created_at >= ${`${query.from}T00:00:00.000Z`}`);
  if (query.to && DATE_RE.test(query.to)) frags.push(Prisma.sql`AND r.created_at <= ${`${query.to}T23:59:59.999Z`}`);
  return frags;
}

/**
 * WHERE fragments shared by the active-metric aggregations: owner scope plus the
 * processed-date range, so all active metrics use identical scope.
 */
function scopeSql(viewer: RunViewer, query: StatsQuery): Prisma.Sql {
  const owner = ownerFrag(viewer, query);
  const frags = [...(owner ? [owner] : []), ...dateFrags(query)];
  return frags.length ? Prisma.join(frags, " ") : Prisma.empty;
}

/** Deletion-date (deleted_at) range fragments, as inclusive UTC day boundaries. */
function deletedDateFrags(query: StatsQuery): Prisma.Sql[] {
  const frags: Prisma.Sql[] = [];
  if (query.from && DATE_RE.test(query.from)) frags.push(Prisma.sql`AND r.deleted_at >= ${`${query.from}T00:00:00.000Z`}`);
  if (query.to && DATE_RE.test(query.to)) frags.push(Prisma.sql`AND r.deleted_at <= ${`${query.to}T23:59:59.999Z`}`);
  return frags;
}

/**
 * Scope for the deleted-jobs container: owner scope plus the date range applied
 * to the deletion date (deleted_at), not the processed date — a job is usually
 * deleted long after it was processed, so this shows jobs deleted within the
 * selected range.
 */
function deletedScopeSql(viewer: RunViewer, query: StatsQuery): Prisma.Sql {
  const owner = ownerFrag(viewer, query);
  const frags = [...(owner ? [owner] : []), ...deletedDateFrags(query)];
  return frags.length ? Prisma.join(frags, " ") : Prisma.empty;
}

export async function getStats(viewer: RunViewer, query: StatsQuery): Promise<StatsResult> {
  const scope = scopeSql(viewer, query);

  // Resume-generating runs, grouped by the engineering domain from Step 2.
  // One classification step and one resume document per run, so no double count.
  const rawCounts = await prisma.$queryRaw<{ domain: string | null; count: number }[]>`
    SELECT (s.output::jsonb ->> 'engineering_domain') AS domain, COUNT(DISTINCT r.id)::int AS count
    FROM processing_runs r
    JOIN step_runs s ON s.processing_id = r.id AND s.step_id = ${STACK_CLASSIFICATION_STEP_ID} AND s.status = 'completed'
    JOIN job_generated_documents d ON d.processing_id = r.id AND d.type = 'resume'
    WHERE s.output IS NOT NULL AND left(s.output, 1) = '{' AND r.is_deleted = false
    ${scope}
    GROUP BY domain
  `;

  const configured = await prisma.engineeringDomain.findMany({
    select: { name: true, label: true },
    orderBy: [{ position: "asc" }, { name: "asc" }],
  });

  // Bucket raw domain values into the configured domains using the same
  // normalization the generator uses; anything unmatched falls into "Other".
  const byKey = new Map<string, { name: string; label: string; count: number }>();
  for (const d of configured) {
    byKey.set(normalizeDomainKey(d.name), { name: d.name, label: d.label || humanizeDomain(d.name), count: 0 });
  }
  let other = 0;
  let generated = 0;
  for (const row of rawCounts) {
    generated += row.count;
    const key = normalizeDomainKey(row.domain ?? "");
    const bucket = key ? byKey.get(key) : undefined;
    if (bucket) bucket.count += row.count;
    else other += row.count;
  }

  const configuredStats = [...byKey.values()];
  const domains: DomainStat[] = configuredStats.map((d) => ({
    name: d.name,
    label: d.label,
    count: d.count,
    share: generated ? Math.round((d.count / generated) * 1000) / 10 : 0,
  }));
  if (other > 0) {
    domains.push({ name: OTHER_KEY, label: "Other", count: other, share: Math.round((other / generated) * 1000) / 10 });
  }
  domains.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const topConfigured = configuredStats.filter((d) => d.count > 0).sort((a, b) => b.count - a.count)[0];

  let activeBusinessDevelopers: number | null = null;
  if (viewer.role === "admin") {
    const rows = await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(DISTINCT r.profile_id)::int AS n
      FROM processing_runs r
      JOIN step_runs s ON s.processing_id = r.id AND s.step_id = ${STACK_CLASSIFICATION_STEP_ID} AND s.status = 'completed'
      JOIN job_generated_documents d ON d.processing_id = r.id AND d.type = 'resume'
      WHERE s.output IS NOT NULL AND left(s.output, 1) = '{' AND r.profile_id IS NOT NULL AND r.is_deleted = false
      ${scope}
    `;
    activeBusinessDevelopers = rows[0]?.n ?? 0;
  }

  // Soft-deleted jobs, kept entirely separate from the active metrics above and
  // surfaced only to admins. A "job" here is any run soft-deleted within the
  // selected date range (by deletion date) for the owner scope, bucketed by its
  // classification domain (unclassified → Other).
  let deleted: DeletedStats | null = null;
  if (viewer.role === "admin") {
    deleted = await computeDeletedStats(deletedScopeSql(viewer, query), configured);
  }

  return {
    range: { from: query.from && DATE_RE.test(query.from) ? query.from : null, to: query.to && DATE_RE.test(query.to) ? query.to : null },
    totals: {
      generated,
      activeDomains: configuredStats.filter((d) => d.count > 0).length,
      totalDomains: configured.length,
      topDomain: topConfigured ? { label: topConfigured.label, count: topConfigured.count } : null,
      activeBusinessDevelopers,
    },
    domains,
    deleted,
  };
}

/**
 * Breakdown of soft-deleted jobs by engineering domain, within the same scope
 * (owner/date) as the active stats. A LEFT JOIN keeps jobs that were never
 * classified; those bucket into "Other". Counted off `is_deleted = true` so
 * these never overlap the active metrics.
 */
async function computeDeletedStats(scope: Prisma.Sql, configured: { name: string; label: string }[]): Promise<DeletedStats> {
  const rawCounts = await prisma.$queryRaw<{ domain: string | null; count: number }[]>`
    SELECT (s.output::jsonb ->> 'engineering_domain') AS domain, COUNT(DISTINCT r.id)::int AS count
    FROM processing_runs r
    LEFT JOIN step_runs s
      ON s.processing_id = r.id AND s.step_id = ${STACK_CLASSIFICATION_STEP_ID} AND s.status = 'completed' AND left(s.output, 1) = '{'
    WHERE r.is_deleted = true
    ${scope}
    GROUP BY domain
  `;

  const byKey = new Map<string, { name: string; label: string; count: number }>();
  for (const d of configured) {
    byKey.set(normalizeDomainKey(d.name), { name: d.name, label: d.label || humanizeDomain(d.name), count: 0 });
  }
  let other = 0;
  let total = 0;
  for (const row of rawCounts) {
    total += row.count;
    const key = normalizeDomainKey(row.domain ?? "");
    const bucket = key ? byKey.get(key) : undefined;
    if (bucket) bucket.count += row.count;
    else other += row.count;
  }

  const domains: DomainStat[] = [...byKey.values()]
    .filter((d) => d.count > 0)
    .map((d) => ({ name: d.name, label: d.label, count: d.count, share: total ? Math.round((d.count / total) * 1000) / 10 : 0 }));
  if (other > 0) {
    domains.push({ name: OTHER_KEY, label: "Other", count: other, share: total ? Math.round((other / total) * 1000) / 10 : 0 });
  }
  domains.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return { total, domains };
}
