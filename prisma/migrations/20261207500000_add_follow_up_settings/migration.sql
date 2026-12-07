-- Admin-configurable follow-up intervals (in days), edited in the new Follow
-- Dates settings tab and used to schedule each follow-up from an attempt date.
-- One row per follow-up number (1..4). Seeded with the defaults 1, 4, 10, 16.
CREATE TABLE "follow_up_settings" (
    "follow_up_number" INTEGER NOT NULL,
    "days" INTEGER NOT NULL,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,

    CONSTRAINT "follow_up_settings_pkey" PRIMARY KEY ("follow_up_number")
);

ALTER TABLE "follow_up_settings" ADD CONSTRAINT "follow_up_settings_number_check" CHECK ("follow_up_number" BETWEEN 1 AND 4);
ALTER TABLE "follow_up_settings" ADD CONSTRAINT "follow_up_settings_days_check" CHECK ("days" BETWEEN 1 AND 20);

INSERT INTO "follow_up_settings" ("follow_up_number", "days", "created_at", "updated_at") VALUES
    (1, 1,  to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    (2, 4,  to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    (3, 10, to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    (4, 16, to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), to_char((now() at time zone 'utc'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
ON CONFLICT ("follow_up_number") DO NOTHING;
