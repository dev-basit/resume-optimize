-- Per-user UI theme preference. Nullable so existing users are NULL until they
-- make their first choice (which triggers the first-time selection modal). The
-- CHECK mirrors the project's other enum-like columns; NULL passes the CHECK, so
-- the "not yet chosen" state is preserved.
ALTER TABLE "profiles" ADD COLUMN "theme_preference" TEXT;

ALTER TABLE "profiles" ADD CONSTRAINT "profiles_theme_preference_check" CHECK ("theme_preference" IN ('dark', 'light'));
