import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { hashPassword } from "@/lib/auth/password";

/** The twelve predefined engineering domains, seeded on first run. */
export const PREDEFINED_ENGINEERING_DOMAINS = [
  "full_stack_engineering",
  "frontend_engineering",
  "backend_engineering",
  "ai_ml_engineering",
  "llm_genai_engineering",
  "devops_engineering",
  "data_engineering",
  "mobile_app_development",
  "crm_development",
  "cms_development",
  "seo_digital_marketing",
  "software_security",
] as const;

/** "full_stack_engineering" -> "Full Stack Engineering" (a readable default label). */
function humanizeDomain(name: string): string {
  return name
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Append-only schema migrations. Never edit an applied migration; add a new
 * version instead. A migration may carry `sql`, a `run(db)` JS step (for seeds
 * that need runtime code such as password hashing), or both.
 */
export const MIGRATIONS: { version: number; sql?: string; run?: (db: DatabaseSync) => void }[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE prompts (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        description   TEXT NOT NULL DEFAULT '',
        step_id       TEXT NOT NULL,
        content       TEXT NOT NULL,
        output_schema TEXT NOT NULL DEFAULT '',
        schema_format TEXT NOT NULL DEFAULT 'none' CHECK (schema_format IN ('json_schema', 'example', 'none')),
        enabled       INTEGER NOT NULL DEFAULT 1,
        version       INTEGER NOT NULL DEFAULT 1,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL
      );
      -- At most one enabled prompt per processing step.
      CREATE UNIQUE INDEX prompts_one_enabled_per_step ON prompts (step_id) WHERE enabled = 1;

      CREATE TABLE resumes (
        id               TEXT PRIMARY KEY,
        name             TEXT NOT NULL,
        stack            TEXT NOT NULL DEFAULT '',
        source_type      TEXT NOT NULL CHECK (source_type IN ('pdf', 'docx', 'txt', 'paste')),
        source_file_name TEXT NOT NULL DEFAULT '',
        content          TEXT NOT NULL,
        active           INTEGER NOT NULL DEFAULT 1,
        created_at       TEXT NOT NULL,
        updated_at       TEXT NOT NULL
      );

      CREATE TABLE processing_runs (
        id                 TEXT PRIMARY KEY,
        job_description    TEXT NOT NULL,
        jd_hash            TEXT NOT NULL,
        status             TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
        current_step       TEXT,
        selected_resume_id TEXT REFERENCES resumes (id) ON DELETE SET NULL,
        error_code         TEXT,
        error_message      TEXT,
        created_at         TEXT NOT NULL,
        updated_at         TEXT NOT NULL
      );
      CREATE INDEX processing_runs_created ON processing_runs (created_at DESC);
      CREATE INDEX processing_runs_jd_status ON processing_runs (jd_hash, status);

      CREATE TABLE step_runs (
        id              TEXT PRIMARY KEY,
        processing_id   TEXT NOT NULL REFERENCES processing_runs (id) ON DELETE CASCADE,
        step_id         TEXT NOT NULL,
        step_order      INTEGER NOT NULL,
        status          TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed', 'skipped')),
        input_snapshot  TEXT,
        prompt_snapshot TEXT,
        raw_response    TEXT,
        output          TEXT,
        error_code      TEXT,
        error_message   TEXT,
        error_details   TEXT,
        started_at      TEXT,
        completed_at    TEXT,
        created_at      TEXT NOT NULL,
        updated_at      TEXT NOT NULL,
        UNIQUE (processing_id, step_id)
      );
    `,
  },
  {
    version: 2,
    sql: `ALTER TABLE processing_runs ADD COLUMN job_title TEXT NOT NULL DEFAULT '';`,
  },
  {
    version: 3,
    sql: `
      -- Step 1 result per job (processing run): extracted technologies and scores.
      CREATE TABLE job_extracted_tools (
        id            TEXT PRIMARY KEY,
        processing_id TEXT NOT NULL REFERENCES processing_runs (id) ON DELETE CASCADE,
        name          TEXT NOT NULL,
        score         INTEGER NOT NULL,
        position      INTEGER NOT NULL,
        created_at    TEXT NOT NULL
      );
      CREATE UNIQUE INDEX job_extracted_tools_unique ON job_extracted_tools (processing_id, name COLLATE NOCASE);

      -- Step 2 result per job: classified resume stacks, linked to a base resume
      -- whose stack label matches (when one exists).
      CREATE TABLE job_resume_stacks (
        id            TEXT PRIMARY KEY,
        processing_id TEXT NOT NULL REFERENCES processing_runs (id) ON DELETE CASCADE,
        stack_name    TEXT NOT NULL,
        score         INTEGER NOT NULL,
        position      INTEGER NOT NULL,
        resume_id     TEXT REFERENCES resumes (id) ON DELETE SET NULL,
        created_at    TEXT NOT NULL
      );
      CREATE UNIQUE INDEX job_resume_stacks_unique ON job_resume_stacks (processing_id, stack_name COLLATE NOCASE);

      ALTER TABLE processing_runs ADD COLUMN experience_years INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    // Profiles + login, engineering domains with base resume/cover letter JSON
    // templates, PDF layout references, tailored document storage, and the job
    // URL / profile link on each processing run.
    version: 4,
    sql: `
      CREATE TABLE profiles (
        id                TEXT PRIMARY KEY,
        username          TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash     TEXT NOT NULL,
        profile_info_json TEXT NOT NULL DEFAULT '{}',
        created_at        TEXT NOT NULL,
        updated_at        TEXT NOT NULL
      );

      -- Login sessions. id is sha256(token); the raw token lives only in the cookie.
      CREATE TABLE sessions (
        id         TEXT PRIMARY KEY,
        profile_id TEXT NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX sessions_profile ON sessions (profile_id);

      CREATE TABLE engineering_domains (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
        label      TEXT NOT NULL DEFAULT '',
        position   INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      -- One base resume JSON and one base cover letter JSON per engineering
      -- domain; the type column distinguishes them.
      CREATE TABLE domain_templates (
        id           TEXT PRIMARY KEY,
        domain_id    TEXT NOT NULL REFERENCES engineering_domains (id) ON DELETE CASCADE,
        type         TEXT NOT NULL CHECK (type IN ('resume', 'cover_letter')),
        content_json TEXT NOT NULL DEFAULT '{}',
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL,
        UNIQUE (domain_id, type)
      );

      -- Reference PDFs uploaded on the PDF Layout screen (layout/colors only).
      CREATE TABLE pdf_layouts (
        type       TEXT PRIMARY KEY CHECK (type IN ('resume', 'cover_letter')),
        file_name  TEXT NOT NULL DEFAULT '',
        data       BLOB,
        notes      TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      -- Generated tailored resume / cover letter JSON and the rendered PDF per run.
      CREATE TABLE job_generated_documents (
        id            TEXT PRIMARY KEY,
        processing_id TEXT NOT NULL REFERENCES processing_runs (id) ON DELETE CASCADE,
        type          TEXT NOT NULL CHECK (type IN ('resume', 'cover_letter')),
        tailored_json TEXT NOT NULL DEFAULT '{}',
        pdf_data      BLOB,
        pdf_file_name TEXT NOT NULL DEFAULT '',
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL,
        UNIQUE (processing_id, type)
      );

      ALTER TABLE processing_runs ADD COLUMN job_url TEXT NOT NULL DEFAULT '';
      ALTER TABLE processing_runs ADD COLUMN profile_id TEXT REFERENCES profiles (id) ON DELETE SET NULL;
    `,
    run(db) {
      const now = new Date().toISOString();
      const insertDomain = db.prepare(
        `INSERT OR IGNORE INTO engineering_domains (id, name, label, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      PREDEFINED_ENGINEERING_DOMAINS.forEach((name, index) => {
        insertDomain.run(randomUUID(), name, humanizeDomain(name), index, now, now);
      });

      // A default login so the app is usable immediately; change it in Profiles.
      const { count } = db.prepare("SELECT COUNT(*) AS count FROM profiles").get() as { count: number };
      if (count === 0) {
        db.prepare(
          `INSERT INTO profiles (id, username, password_hash, profile_info_json, created_at, updated_at)
           VALUES (?, ?, ?, '{}', ?, ?)`,
        ).run(randomUUID(), "admin", hashPassword("admin"), now, now);
      }
    },
  },
];
