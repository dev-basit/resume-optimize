-- Soft delete for Job History. Adds an is_deleted flag on the existing Job
-- History table (processing_runs). Soft-deleted jobs are hidden from the listing
-- and excluded from active statistics, but their rows and related follow-up
-- records are preserved. Native boolean, NOT NULL DEFAULT false so every
-- existing job stays active (backward compatible).
ALTER TABLE "processing_runs" ADD COLUMN "is_deleted" BOOLEAN NOT NULL DEFAULT false;

-- Listing and stats always filter by owner/date among non-deleted rows; this
-- partial index keeps those scans fast as deleted rows accumulate.
CREATE INDEX "processing_runs_active" ON "processing_runs"("created_at" DESC) WHERE "is_deleted" = false;
