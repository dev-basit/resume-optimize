-- Remove the per-contact is_follow_up flag. The job-level follow_up master
-- switch on processing_runs is the single follow-up control; the per-contact
-- toggle was redundant and has been dropped from the UI and API.
ALTER TABLE "job_follow_ups" DROP COLUMN "is_follow_up";
