import "server-only";
import { randomUUID } from "node:crypto";
import { type Db, nowIso, prisma } from "@/lib/database/prisma";
import type { JobResults } from "@/types/processing";
import {
  StackClassificationContract,
  ToolsExtractionContract,
  dedupeNamed,
  normalizeStackName,
  parseExperienceYears,
} from "./contracts";

/**
 * Structured results saved against a job (processing run). Writers are called
 * inside the step-completion transaction and replace the step's previous
 * records, so retries never create duplicates.
 */

export async function saveExtractedTools(db: Db, processingId: string, output: unknown): Promise<void> {
  const { job_extracted_tools } = ToolsExtractionContract.parse(output);
  const tools = dedupeNamed(job_extracted_tools);
  const now = nowIso();
  await db.jobExtractedTool.deleteMany({ where: { processingId } });
  if (tools.length) {
    await db.jobExtractedTool.createMany({
      data: tools.map((tool, position) => ({ id: randomUUID(), processingId, name: tool.name, score: tool.score, position, createdAt: now })),
    });
  }
}

/** Base resume ids by normalized stack label (active and most recently updated first). */
async function resumesByStack(db: Db): Promise<Map<string, string>> {
  const rows = await db.resume.findMany({
    where: { stack: { not: "" } },
    orderBy: [{ active: "desc" }, { updatedAt: "desc" }],
    select: { id: true, stack: true },
  });
  const map = new Map<string, string>();
  for (const row of rows) {
    const key = normalizeStackName(row.stack);
    if (key && !map.has(key)) map.set(key, row.id);
  }
  return map;
}

export async function saveStackClassification(db: Db, processingId: string, output: unknown): Promise<void> {
  const parsed = StackClassificationContract.parse(output);
  const stacks = dedupeNamed(parsed.resume_stack);
  const experienceYears = parseExperienceYears(parsed.experience_years);
  const resumeIds = await resumesByStack(db);
  const now = nowIso();

  await db.jobResumeStack.deleteMany({ where: { processingId } });
  if (stacks.length) {
    await db.jobResumeStack.createMany({
      data: stacks.map((stack, position) => ({
        id: randomUUID(),
        processingId,
        stackName: stack.name,
        score: stack.score,
        position,
        resumeId: resumeIds.get(normalizeStackName(stack.name)) ?? null,
        createdAt: now,
      })),
    });
  }
  await db.processingRun.update({ where: { id: processingId }, data: { experienceYears, updatedAt: now } });
}

/** Structured results for a job, for display and later processing steps. */
export async function getJobResults(processingId: string): Promise<JobResults> {
  const [tools, stacks, run] = await Promise.all([
    prisma.jobExtractedTool.findMany({ where: { processingId }, orderBy: { position: "asc" }, select: { name: true, score: true } }),
    prisma.jobResumeStack.findMany({
      where: { processingId },
      orderBy: { position: "asc" },
      select: { stackName: true, score: true, resumeId: true, resume: { select: { name: true } } },
    }),
    prisma.processingRun.findUnique({ where: { id: processingId }, select: { experienceYears: true } }),
  ]);
  return {
    tools: tools.map((t) => ({ name: t.name, score: t.score })),
    resumeStacks: stacks.map((s) => ({ name: s.stackName, score: s.score, resumeId: s.resumeId, resumeName: s.resume?.name ?? null })),
    experienceYears: run?.experienceYears ?? 0,
  };
}
