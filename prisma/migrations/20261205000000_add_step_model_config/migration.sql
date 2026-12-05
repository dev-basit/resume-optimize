-- Per-step LLM model configuration. Replaces the single OPENAI_MODEL env var:
-- each processing step now reads its model from this table on every run, and
-- admins edit it in Settings.
CREATE TABLE "step_model_configs" (
    "step_id" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,
    CONSTRAINT "step_model_configs_pkey" PRIMARY KEY ("step_id")
);

-- Seed sensible defaults that apply the Rank 1 (cheaper models) + Rank 2
-- (per-step tiering) optimizations: the two lightweight extraction/classification
-- steps use a nano model, the two generation steps use a mini model. Admins can
-- change any of these in Settings. ON CONFLICT keeps existing rows untouched.
INSERT INTO "step_model_configs" ("step_id", "model", "created_at", "updated_at") VALUES
    ('tools_extraction',      'gpt-4.1-nano', to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    ('stack_classification',  'gpt-4.1-nano', to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    ('tailored_resume',       'gpt-4.1-mini', to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    ('tailored_cover_letter', 'gpt-4.1-mini', to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
ON CONFLICT ("step_id") DO NOTHING;
