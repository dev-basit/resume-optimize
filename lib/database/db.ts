import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "./migrations";

/**
 * SQLite database using Node's built-in `node:sqlite` (no extra dependency).
 *
 * The file lives at DATABASE_PATH (default: ./data/app.db). On hosts with an
 * ephemeral filesystem, point DATABASE_PATH at a persistent disk; otherwise data
 * is lost when the server restarts. Only the repository modules in
 * services/{prompts,resumes,processing} talk to this connection, so swapping
 * the engine later only touches those files.
 */

export class DatabaseError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "DatabaseError";
  }
}

const globalDb = globalThis as typeof globalThis & { __appDb?: DatabaseSync };

function databasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), "data", "app.db");
}

function open(): DatabaseSync {
  const file = databasePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const applied = new Set(
    (db.prepare("SELECT version FROM schema_migrations").all() as { version: number }[]).map((r) => r.version),
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    db.exec("BEGIN");
    try {
      if (migration.sql) db.exec(migration.sql);
      // Optional JS step for data seeding that needs runtime code (e.g. hashing).
      migration.run?.(db);
      db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(
        migration.version,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw new DatabaseError(`Database migration ${migration.version} failed.`, { cause: error });
    }
  }
}

/** Shared connection (survives dev hot reloads). */
export function getDb(): DatabaseSync {
  if (!globalDb.__appDb) {
    try {
      globalDb.__appDb = open();
    } catch (error) {
      if (error instanceof DatabaseError) throw error;
      throw new DatabaseError("The database could not be opened.", { cause: error });
    }
  }
  return globalDb.__appDb;
}

/** Run several statements atomically. */
export function transaction<T>(work: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work(db);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}
