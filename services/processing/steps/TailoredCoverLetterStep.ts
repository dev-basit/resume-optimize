import "server-only";
import { nowIso } from "@/lib/database/prisma";
import { AppError } from "@/lib/errors";
import { parseJson } from "@/lib/jsonValue";
import { resolveTemplateJson } from "@/services/domains/EngineeringDomainService";
import { upsertTailoredJson } from "../GeneratedDocumentRepository";
import { applyIdentityToCoverLetter, requireProfileIdentity } from "../profileIdentity";
import { runPromptStep } from "../promptStep";
import type { StepDefinition } from "../types";
import { STACK_CLASSIFICATION_STEP_ID } from "./StackClassificationStep";
import { TAILORED_RESUME_STEP_ID, engineeringDomainOf } from "./TailoredResumeStep";

export const TAILORED_COVER_LETTER_STEP_ID = "tailored_cover_letter";

/** Case/format-insensitive key lookup ("Follow-Up" == "follow_up" == "followUp"). */
function looseGet(obj: Record<string, unknown>, ...candidates: string[]): unknown {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const want = new Set(candidates.map(norm));
  for (const [k, v] of Object.entries(obj)) if (want.has(norm(k))) return v;
  return undefined;
}

/** A follow-up message value as a string (missing → ""), preserving its formatting. */
function messageString(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

/**
 * The four follow-up messages from the cover letter JSON's root-level "Follow-Up"
 * object (keys First/Second/Third/Fourth). Any missing message becomes "". Line
 * breaks and formatting are preserved verbatim.
 */
export function extractFollowUpMessages(output: unknown): {
  first: string;
  second: string;
  third: string;
  fourth: string;
} {
  const root = output && typeof output === "object" && !Array.isArray(output) ? (output as Record<string, unknown>) : {};
  const raw = looseGet(root, "Follow-Up", "FollowUp", "FollowUps", "follow_up_messages");
  const fu = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    first: messageString(looseGet(fu, "First", "FirstFollowUp", "1")),
    second: messageString(looseGet(fu, "Second", "SecondFollowUp", "2")),
    third: messageString(looseGet(fu, "Third", "ThirdFollowUp", "3")),
    fourth: messageString(looseGet(fu, "Fourth", "FourthFollowUp", "4")),
  };
}

/**
 * Step 4 (Part A): tailor the engineering domain's base cover letter JSON to the
 * job, using the same OpenAI model as Step 3. It receives the base cover letter
 * JSON (selected from Step 2's engineering_domain), the centralized profile JSON,
 * Step 2's output, and Step 3's tailored resume JSON. Schema and keys preserved.
 */
export const TailoredCoverLetterStep: StepDefinition = {
  id: TAILORED_COVER_LETTER_STEP_ID,
  name: "Tailored Cover Letter",
  order: 4,
  description: "Tailors the engineering domain's base cover letter JSON to the job, preserving its schema and keys.",
  dependsOn: [TAILORED_RESUME_STEP_ID],
  requiresPrompt: true,
  variables: [
    { name: "BASE_COVER_LETTER_JSON", description: "The base cover letter JSON for the engineering domain from Step 2 (selected automatically)." },
    { name: "PROFILE_INFO_JSON", description: "The signed-in profile's centralized profile JSON." },
    {
      name: "JOB_INFO_JSON",
      description: "Step 2 (Resume / Stack Classification) output JSON.",
      sourceStepId: STACK_CLASSIFICATION_STEP_ID,
    },
    {
      name: "TAILORED_RESUME_JSON",
      description: "Step 3 (Tailored Resume) output JSON.",
      sourceStepId: TAILORED_RESUME_STEP_ID,
    },
  ],

  async execute(ctx) {
    // Validate the signed-in profile before spending an AI call on it.
    const identity = requireProfileIdentity(ctx.profileInfo);
    const step2 = ctx.previousOutputs[STACK_CLASSIFICATION_STEP_ID];
    const domain = engineeringDomainOf(step2);
    if (!domain) {
      throw new AppError("MISSING_DOMAIN", "Step 2 did not provide an engineering_domain to select a base cover letter.", 422);
    }
    const base = await resolveTemplateJson(domain, "cover_letter");
    if (!base) {
      throw new AppError(
        "MISSING_BASE_TEMPLATE",
        `No base cover letter JSON is configured for engineering domain “${domain}”. Add it in Engineering Domains.`,
        422,
      );
    }
    const tailoredResume = ctx.previousOutputs[TAILORED_RESUME_STEP_ID];
    const result = await runPromptStep(
      TAILORED_COVER_LETTER_STEP_ID,
      {
        BASE_COVER_LETTER_JSON: parseJson(base.json),
        PROFILE_INFO_JSON: ctx.profileInfo,
        JOB_INFO_JSON: step2,
        TAILORED_RESUME_JSON: tailoredResume,
      },
      ctx,
    );
    // The candidate's name and contact details always come from the profile
    // (title from the tailored resume), never from the base template.
    return { ...result, output: applyIdentityToCoverLetter(result.output, identity, tailoredResume) };
  },

  async persist(db, processingId, output) {
    await upsertTailoredJson(db, processingId, "cover_letter", JSON.stringify(output ?? {}));
    // Also store the four follow-up messages on the job so the Follow-Up screen
    // can copy each one. Re-written on every (re)generation; missing ones are "".
    const messages = extractFollowUpMessages(output);
    await db.processingRun.update({
      where: { id: processingId },
      data: {
        firstFollowUp: messages.first,
        secondFollowUp: messages.second,
        thirdFollowUp: messages.third,
        fourthFollowUp: messages.fourth,
        updatedAt: nowIso(),
      },
    });
  },
};
