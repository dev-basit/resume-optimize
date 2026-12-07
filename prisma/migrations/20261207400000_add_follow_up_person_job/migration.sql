-- Classify each follow-up contact (LinkedIn or email) as a recruiter or an
-- employee at the company. NOT NULL DEFAULT 'RECRUITER' so any existing contacts
-- get a value; new contacts always supply one via the API.
ALTER TABLE "job_follow_ups" ADD COLUMN "person_job" TEXT NOT NULL DEFAULT 'RECRUITER';

ALTER TABLE "job_follow_ups" ADD CONSTRAINT "job_follow_ups_person_job_check" CHECK ("person_job" IN ('RECRUITER', 'EMPLOYEE'));
