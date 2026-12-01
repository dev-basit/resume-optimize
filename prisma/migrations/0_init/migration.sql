-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "prompts" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "step_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "output_schema" TEXT NOT NULL DEFAULT '',
    "schema_format" TEXT NOT NULL DEFAULT 'none',
    "enabled" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "prompts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resumes" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "stack" TEXT NOT NULL DEFAULT '',
    "source_type" TEXT NOT NULL,
    "source_file_name" TEXT NOT NULL DEFAULT '',
    "content" TEXT NOT NULL,
    "active" INTEGER NOT NULL DEFAULT 1,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "resumes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processing_runs" (
    "id" TEXT NOT NULL,
    "job_description" TEXT NOT NULL,
    "jd_hash" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "current_step" TEXT,
    "selected_resume_id" TEXT,
    "error_code" TEXT,
    "error_message" TEXT,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,
    "job_title" TEXT NOT NULL DEFAULT '',
    "experience_years" INTEGER NOT NULL DEFAULT 0,
    "job_url" TEXT NOT NULL DEFAULT '',
    "profile_id" TEXT,

    CONSTRAINT "processing_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "step_runs" (
    "id" TEXT NOT NULL,
    "processing_id" TEXT NOT NULL,
    "step_id" TEXT NOT NULL,
    "step_order" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "input_snapshot" TEXT,
    "prompt_snapshot" TEXT,
    "raw_response" TEXT,
    "output" TEXT,
    "error_code" TEXT,
    "error_message" TEXT,
    "error_details" TEXT,
    "started_at" TEXT,
    "completed_at" TEXT,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "step_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_extracted_tools" (
    "id" TEXT NOT NULL,
    "processing_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TEXT NOT NULL,

    CONSTRAINT "job_extracted_tools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_resume_stacks" (
    "id" TEXT NOT NULL,
    "processing_id" TEXT NOT NULL,
    "stack_name" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "resume_id" TEXT,
    "created_at" TEXT NOT NULL,

    CONSTRAINT "job_resume_stacks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profiles" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "profile_info_json" TEXT NOT NULL DEFAULT '{}',
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "profile_id" TEXT NOT NULL,
    "created_at" TEXT NOT NULL,
    "expires_at" TEXT NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "engineering_domains" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "engineering_domains_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "domain_templates" (
    "id" TEXT NOT NULL,
    "domain_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "content_json" TEXT NOT NULL DEFAULT '{}',
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "domain_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pdf_layouts" (
    "type" TEXT NOT NULL,
    "file_name" TEXT NOT NULL DEFAULT '',
    "data" BYTEA,
    "notes" TEXT NOT NULL DEFAULT '',
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "pdf_layouts_pkey" PRIMARY KEY ("type")
);

-- CreateTable
CREATE TABLE "job_generated_documents" (
    "id" TEXT NOT NULL,
    "processing_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "tailored_json" TEXT NOT NULL DEFAULT '{}',
    "pdf_data" BYTEA,
    "pdf_file_name" TEXT NOT NULL DEFAULT '',
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "job_generated_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "processing_runs_created" ON "processing_runs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "processing_runs_jd_status" ON "processing_runs"("jd_hash", "status");

-- CreateIndex
CREATE UNIQUE INDEX "step_runs_processing_id_step_id_key" ON "step_runs"("processing_id", "step_id");

-- CreateIndex
CREATE INDEX "sessions_profile" ON "sessions"("profile_id");

-- CreateIndex
CREATE UNIQUE INDEX "domain_templates_domain_id_type_key" ON "domain_templates"("domain_id", "type");

-- CreateIndex
CREATE UNIQUE INDEX "job_generated_documents_processing_id_type_key" ON "job_generated_documents"("processing_id", "type");

-- AddForeignKey
ALTER TABLE "processing_runs" ADD CONSTRAINT "processing_runs_selected_resume_id_fkey" FOREIGN KEY ("selected_resume_id") REFERENCES "resumes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "processing_runs" ADD CONSTRAINT "processing_runs_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "step_runs" ADD CONSTRAINT "step_runs_processing_id_fkey" FOREIGN KEY ("processing_id") REFERENCES "processing_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_extracted_tools" ADD CONSTRAINT "job_extracted_tools_processing_id_fkey" FOREIGN KEY ("processing_id") REFERENCES "processing_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_resume_stacks" ADD CONSTRAINT "job_resume_stacks_processing_id_fkey" FOREIGN KEY ("processing_id") REFERENCES "processing_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_resume_stacks" ADD CONSTRAINT "job_resume_stacks_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domain_templates" ADD CONSTRAINT "domain_templates_domain_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "engineering_domains"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_generated_documents" ADD CONSTRAINT "job_generated_documents_processing_id_fkey" FOREIGN KEY ("processing_id") REFERENCES "processing_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================================
-- SQLite-parity constraints that Prisma cannot express in the schema DSL.
-- These reproduce the original CHECK constraints, the partial unique index,
-- and the case-insensitive (COLLATE NOCASE) unique constraints exactly.
-- ============================================================================

-- prompts: at most one ENABLED prompt per step (partial unique index).
CREATE UNIQUE INDEX "prompts_one_enabled_per_step" ON "prompts" ("step_id") WHERE "enabled" = 1;

-- Case-insensitive uniqueness (COLLATE NOCASE -> functional LOWER() indexes).
CREATE UNIQUE INDEX "profiles_username_lower_key" ON "profiles" (LOWER("username"));
CREATE UNIQUE INDEX "engineering_domains_name_lower_key" ON "engineering_domains" (LOWER("name"));
CREATE UNIQUE INDEX "job_extracted_tools_unique" ON "job_extracted_tools" ("processing_id", LOWER("name"));
CREATE UNIQUE INDEX "job_resume_stacks_unique" ON "job_resume_stacks" ("processing_id", LOWER("stack_name"));

-- Enum-like CHECK constraints.
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_schema_format_check" CHECK ("schema_format" IN ('json_schema', 'example', 'none'));
ALTER TABLE "resumes" ADD CONSTRAINT "resumes_source_type_check" CHECK ("source_type" IN ('pdf', 'docx', 'txt', 'paste'));
ALTER TABLE "processing_runs" ADD CONSTRAINT "processing_runs_status_check" CHECK ("status" IN ('pending', 'running', 'completed', 'failed'));
ALTER TABLE "step_runs" ADD CONSTRAINT "step_runs_status_check" CHECK ("status" IN ('pending', 'running', 'completed', 'failed', 'skipped'));
ALTER TABLE "domain_templates" ADD CONSTRAINT "domain_templates_type_check" CHECK ("type" IN ('resume', 'cover_letter'));
ALTER TABLE "pdf_layouts" ADD CONSTRAINT "pdf_layouts_type_check" CHECK ("type" IN ('resume', 'cover_letter'));
ALTER TABLE "job_generated_documents" ADD CONSTRAINT "job_generated_documents_type_check" CHECK ("type" IN ('resume', 'cover_letter'));
