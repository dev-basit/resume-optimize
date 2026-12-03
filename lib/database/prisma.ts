import "server-only";
import { Prisma, PrismaClient } from "@prisma/client";

/**
 * Shared Prisma Client (survives dev hot reloads). Reads the PostgreSQL
 * connection from DATABASE_URL via prisma/schema.prisma. This is the single
 * database access layer for the application.
 */
const globalForPrisma = globalThis as typeof globalThis & { __prisma?: PrismaClient };

export const prisma: PrismaClient = globalForPrisma.__prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.__prisma = prisma;

export { Prisma };

/** A Prisma client or an interactive-transaction client (both expose the model delegates). */
export type Db = Prisma.TransactionClient;

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Generous bounds for interactive/batch transactions. A serverless Postgres
 * cold start (Neon scale-to-zero can take several seconds to wake) would
 * otherwise blow past Prisma's 5s default and abort short write transactions
 * with "Transaction already closed". Normal operations still finish in
 * milliseconds; the larger bound only matters while the database is waking.
 */
export const TX_OPTIONS = { maxWait: 15_000, timeout: 30_000 } as const;

/** True for Prisma errors that mean the database itself is unavailable. */
export function isDatabaseUnavailable(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientRustPanicError ||
    (error instanceof Prisma.PrismaClientKnownRequestError && ["P1000", "P1001", "P1002", "P1008", "P1017"].includes(error.code))
  );
}

/** True for a unique-constraint violation (Prisma P2002). */
export function isUniqueViolation(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
