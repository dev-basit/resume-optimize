/**
 * Application error with a user-safe message and an HTTP status. Services throw
 * these for expected failures (validation, not found, conflicts, missing config).
 */
export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  /** Optional field-level details for forms. */
  readonly fields?: Record<string, string>;

  constructor(code: string, message: string, status = 400, fields?: Record<string, string>) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

export const notFound = (what: string) => new AppError("NOT_FOUND", `${what} was not found.`, 404);
