import type { ApiErrorBody, ParseResumeResponse, StageId } from "@/types/resume";

export class ClientApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly stage?: StageId,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ClientApiError";
  }
}

export async function readError(response: Response): Promise<ClientApiError> {
  try {
    const body = (await response.json()) as ApiErrorBody;
    if (body?.error?.message) {
      return new ClientApiError(body.error.code, body.error.message, undefined, body.error.fields);
    }
  } catch {
    // non-JSON error body
  }
  if (response.status === 413) {
    return new ClientApiError("PAYLOAD_TOO_LARGE", "The upload is too large.");
  }
  return new ClientApiError("HTTP_" + response.status, `Request failed (${response.status}). Please try again.`);
}

export async function uploadResume(file: File, signal?: AbortSignal): Promise<ParseResumeResponse> {
  const form = new FormData();
  form.append("file", file);
  let response: Response;
  try {
    response = await fetch("/api/resume/parse", { method: "POST", body: form, signal });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ClientApiError("NETWORK", "Could not reach the server. Check your connection and try again.");
  }
  if (!response.ok) throw await readError(response);
  return response.json();
}
