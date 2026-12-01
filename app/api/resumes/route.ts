import { handle, json, readJson } from "@/lib/http";
import { MAX_RESUME_CHARS } from "@/lib/validation";
import { createResume, listResumes } from "@/services/resumes/ResumeService";

export const GET = handle("api/resumes", async () => json({ resumes: await listResumes() }));

/** Create a base resume from extracted (POST /api/resume/parse) or pasted text. */
export const POST = handle("api/resumes", async (request: Request) => {
  const resume = await createResume(await readJson(request, MAX_RESUME_CHARS * 4 + 16 * 1024));
  return json({ resume }, 201);
});
