import { requireProfile } from "@/lib/auth/session";
import { handle, json, readJson } from "@/lib/http";
import { deleteFollowUpContact, updateFollowUpContact } from "@/services/jobHistory/JobFollowUpService";

type Ctx = RouteContext<"/api/job-history/[id]/follow-up/contacts/[contactId]">;

/** Edit a contact's fields (type is fixed; rejected when follow-ups are off). */
export const PATCH = handle("api/job-history/[id]/follow-up/contacts/[contactId]", async (request: Request, ctx: Ctx) => {
  const profile = await requireProfile();
  const { id, contactId } = await ctx.params;
  const contact = await updateFollowUpContact(profile, id, contactId, await readJson(request));
  return json({ contact });
});

/** Remove a contact and its follow-up attempts (rejected when follow-ups are off). */
export const DELETE = handle("api/job-history/[id]/follow-up/contacts/[contactId]", async (_req: Request, ctx: Ctx) => {
  const profile = await requireProfile();
  const { id, contactId } = await ctx.params;
  await deleteFollowUpContact(profile, id, contactId);
  return new Response(null, { status: 204 });
});
