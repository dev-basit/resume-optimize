import { requireProfile } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { deleteFollowUpTrack, upsertFollowUpTrack } from "@/services/jobHistory/JobFollowUpService";

type Ctx = RouteContext<"/api/job-history/[id]/follow-up/contacts/[contactId]/tracks/[number]">;

/** Set attempt N (1..4) for a contact: { "followUpDate": "YYYY-MM-DD" }. */
export const PUT = handle(
  "api/job-history/[id]/follow-up/contacts/[contactId]/tracks/[number]",
  async (request: Request, ctx: Ctx) => {
    const profile = await requireProfile();
    const { id, contactId, number } = await ctx.params;
    const track = await upsertFollowUpTrack(profile, id, contactId, Number(number), await readJson(request));
    return json({ track });
  },
);

/** Clear attempt N (1..4) for a contact. */
export const DELETE = handle(
  "api/job-history/[id]/follow-up/contacts/[contactId]/tracks/[number]",
  async (_req: Request, ctx: Ctx) => {
    const profile = await requireProfile();
    const { id, contactId, number } = await ctx.params;
    await deleteFollowUpTrack(profile, id, contactId, Number(number));
    return new Response(null, { status: 204 });
  },
);
