import { requireProfile } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { createFollowUpContact } from "@/services/jobHistory/JobFollowUpService";

type Ctx = RouteContext<"/api/job-history/[id]/follow-up/contacts">;

/** Add a LinkedIn or email contact to a job (rejected when follow-ups are off). */
export const POST = handle("api/job-history/[id]/follow-up/contacts", async (request: Request, ctx: Ctx) => {
  const profile = await requireProfile();
  const { id } = await ctx.params;
  const contact = await createFollowUpContact(profile, id, await readJson(request));
  return json({ contact }, 201);
});
