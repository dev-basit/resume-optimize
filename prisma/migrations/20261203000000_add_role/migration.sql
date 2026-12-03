-- Access role for each profile. Existing rows default to 'business_developer';
-- the admin account is set to 'admin' by the roles setup script. The CHECK
-- mirrors the project's other enum-like columns.
ALTER TABLE "profiles" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'business_developer';

ALTER TABLE "profiles" ADD CONSTRAINT "profiles_role_check" CHECK ("role" IN ('admin', 'business_developer'));
