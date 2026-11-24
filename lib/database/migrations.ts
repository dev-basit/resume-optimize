/**
 * Append-only schema migrations. Never edit an applied migration; add a new
 * version instead.
 */
export const MIGRATIONS: { version: number; sql: string }[] = [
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
];
