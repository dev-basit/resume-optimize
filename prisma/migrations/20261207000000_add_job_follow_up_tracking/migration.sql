-- Job follow-up tracking. Extends the existing Job History table
-- (processing_runs) with a per-job enable flag, and adds two new tables: one for
-- LinkedIn/Email contacts per job, and one for the individual follow-up attempts
-- (1..4) made against each contact. All relationships cascade from the job so
-- deleting a run cleans up its follow-up data; no existing data is touched.

-- 1. Enable/disable flag on the existing Job History table. Native boolean,
--    NOT NULL DEFAULT true so every existing run keeps follow-ups enabled
--    (backward compatible).
ALTER TABLE "processing_runs" ADD COLUMN "follow_up" BOOLEAN NOT NULL DEFAULT true;

-- 2. Contacts: LinkedIn profiles / recruiter emails attached to a job.
CREATE TABLE "job_follow_ups" (
    "id" TEXT NOT NULL,
    "job_history_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "profile_url" TEXT,
    "email" TEXT,
    "connection_status" TEXT,
    "is_follow_up" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "job_follow_ups_pkey" PRIMARY KEY ("id")
);

-- 3. Follow-up attempts: up to four per contact, each with the date it was sent.
CREATE TABLE "job_follow_up_tracks" (
    "id" TEXT NOT NULL,
    "job_history_id" TEXT NOT NULL,
    "job_follow_up_id" TEXT NOT NULL,
    "follow_up_number" INTEGER NOT NULL,
    "follow_up_date" TEXT NOT NULL,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "job_follow_up_tracks_pkey" PRIMARY KEY ("id")
);

-- Indexes for the foreign keys used by the Job History read/write paths.
CREATE INDEX "job_follow_ups_job_history" ON "job_follow_ups"("job_history_id");
CREATE INDEX "job_follow_up_tracks_job_history" ON "job_follow_up_tracks"("job_history_id");

-- A contact has at most one record per attempt number (1..4).
CREATE UNIQUE INDEX "job_follow_up_tracks_contact_number" ON "job_follow_up_tracks"("job_follow_up_id", "follow_up_number");

-- Foreign keys. Contacts and tracks both link directly to the job; tracks also
-- link to their parent contact. Everything cascades on delete.
ALTER TABLE "job_follow_ups" ADD CONSTRAINT "job_follow_ups_job_history_id_fkey" FOREIGN KEY ("job_history_id") REFERENCES "processing_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_follow_up_tracks" ADD CONSTRAINT "job_follow_up_tracks_job_history_id_fkey" FOREIGN KEY ("job_history_id") REFERENCES "processing_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_follow_up_tracks" ADD CONSTRAINT "job_follow_up_tracks_job_follow_up_id_fkey" FOREIGN KEY ("job_follow_up_id") REFERENCES "job_follow_ups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Enum-like / range CHECK constraints (Prisma cannot express these in-schema).
ALTER TABLE "job_follow_ups" ADD CONSTRAINT "job_follow_ups_type_check" CHECK ("type" IN ('LINKEDIN_MESSAGE', 'EMAIL'));
ALTER TABLE "job_follow_ups" ADD CONSTRAINT "job_follow_ups_connection_status_check" CHECK ("connection_status" IS NULL OR "connection_status" IN ('PENDING', 'ACCEPTED'));
ALTER TABLE "job_follow_up_tracks" ADD CONSTRAINT "job_follow_up_tracks_number_check" CHECK ("follow_up_number" BETWEEN 1 AND 4);
