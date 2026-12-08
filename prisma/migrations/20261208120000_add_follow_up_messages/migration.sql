-- Per-job follow-up messages generated with the tailored cover letter (Step 4).
-- Extracted from the cover letter JSON's root-level "Follow-Up" object and stored
-- on the Job History table (processing_runs), one column per message. New columns
-- default to '' so every existing job is backward compatible; no data is touched.
ALTER TABLE "processing_runs" ADD COLUMN "first_follow_up" TEXT NOT NULL DEFAULT '';
ALTER TABLE "processing_runs" ADD COLUMN "second_follow_up" TEXT NOT NULL DEFAULT '';
ALTER TABLE "processing_runs" ADD COLUMN "third_follow_up" TEXT NOT NULL DEFAULT '';
ALTER TABLE "processing_runs" ADD COLUMN "fourth_follow_up" TEXT NOT NULL DEFAULT '';
