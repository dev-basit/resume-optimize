-- Records when a job was soft-deleted, so the admin deleted-jobs stats can be
-- filtered by deletion date within the selected date range (a job is usually
-- deleted long after it was processed, so filtering those stats by created_at
-- would hide recently-deleted older jobs). Nullable: null while the job is
-- active. Backfill existing soft-deleted rows from updated_at, which held the
-- deletion time (the soft-delete was their last write).
ALTER TABLE "processing_runs" ADD COLUMN "deleted_at" TEXT;

UPDATE "processing_runs" SET "deleted_at" = "updated_at" WHERE "is_deleted" = true AND "deleted_at" IS NULL;
