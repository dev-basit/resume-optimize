# ATS Resume Optimizer

Upload your base resume (PDF, DOCX, TXT, or pasted text), paste a job description, and generate:

- a job-specific, ATS-friendly resume PDF (single column, embedded fonts, selectable text)
- a tailored cover letter PDF
- a job-match and keyword-coverage analysis, plus fact-check warnings for anything that can't be traced to your base resume

## Setup

```bash
npm install
cp .env.example .env.local   # then fill in your provider, key, and model
npm run dev
```

### AI provider

| Variable | Purpose |
| --- | --- |
| `AI_PROVIDER` | `openai` (default; the only provider currently) |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | OpenAI credentials and model (optional `OPENAI_BASE_URL`) |
| `OPENAI_STRUCTURED_OUTPUT` | `json_schema` / `json_object` / `prompt`. Unsupported modes fall back automatically |
| `AI_TIMEOUT_MS`, `AI_MAX_RETRIES`, `AI_TEMPERATURE` | Optional tuning |
| `PDF_PAGE_SIZE`, `DOCUMENT_TTL_MINUTES` | `LETTER`/`A4`; how long generated PDFs stay downloadable |

The app starts without any keys. Generation then returns a clear configuration error.

To add a provider (Anthropic, Gemini, …): implement `AIProvider` (`types/ai.ts`), add its config in `lib/env.ts`, and register it in `services/ai/AIService.ts`. The resume logic doesn't change.

## Application structure

Sign in first. A default profile `admin` / `admin` is seeded on first run — change it (or add more) in **Profiles**. Logging out and switching profiles is done from the sidebar.

The app has a sidebar with these modules:

- **Resumes**
  - **Processing** (`/dashboard`): enter a job title, optional job URL, and paste a job description, then click **Start Processing**. Registered steps run in order on the server; progress, results, raw AI responses, inputs and the prompt version used are saved per run and can be revisited from *Recent runs*. A failed run keeps earlier results and can be retried from the failed step. The signed-in profile's centralized JSON feeds the tailoring steps.
  - **Base Resumes** (`/resumes`): multiple independent base resumes (name, stack label, extracted content, active flag). Active resumes are passed to the classification step.
  - **Quick Generate** (`/quick-generate`): the original one-click optimizer described below, unchanged.
- **Prompts** (`/prompts`): create, edit, view, delete and enable or disable the AI prompts. Each prompt belongs to one processing step and only one prompt per step can be enabled. Nothing is seeded; processing won't start until every step has an enabled prompt.
- **Profiles** (`/profiles`): each profile has a login and one centralized `profile_info_json` used for every tailored resume and cover letter. Updating it is reflected on the next generation/retry.
- **Engineering Domains** (`/engineering-domains`): the twelve predefined domains are seeded. Each keeps one base resume JSON and one base cover letter JSON (distinguished by a `type`), selected automatically from Step 2's `engineering_domain`. The schema/keys are fixed by you; only content changes.
- **PDF Layouts** (`/pdf-layouts`): upload one reference PDF for the resume and one for the cover letter, used only as a reference for layout, formatting and colors when PDFs are rendered from the fixed JSON.

### Processing pipeline

| Step | Id | Prompt variables |
| --- | --- | --- |
| 1. Tools and Frameworks Extraction | `tools_extraction` | `{{JOB_TITLE}}`, `{{JOB_DESCRIPTION}}` |
| 2. Resume / Stack Classification | `stack_classification` | `{{JOB_TITLE}}`, `{{JOB_DESCRIPTION}}`, `{{TOOLS_EXTRACTION}}` (Step 1 output), `{{AVAILABLE_RESUMES}}` (active resumes: id, name, stack) |
| 3. Tailored Resume | `tailored_resume` | `{{BASE_RESUME_JSON}}` (domain base, auto-selected), `{{PROFILE_INFO_JSON}}`, `{{JOB_INFO_JSON}}` (Step 2 output) |
| 4. Tailored Cover Letter | `tailored_cover_letter` | `{{BASE_COVER_LETTER_JSON}}` (domain base, auto-selected), `{{PROFILE_INFO_JSON}}`, `{{JOB_INFO_JSON}}` (Step 2 output), `{{TAILORED_RESUME_JSON}}` (Step 3 output) |

Steps 3 and 4 produce **Part A** — the tailored JSON, stored verbatim — using the same OpenAI model and their own prompts, preserving the base JSON's schema and keys. **Part B** renders the PDF on demand from that stored JSON through `@react-pdf/renderer` (`services/pdf/TailoredDocumentPDF.tsx`) — no AI, content never modified — and the dashboard shows each PDF after its step with view/download buttons (also in the second column's header). The PDF layout is currently a schema-agnostic ATS scaffold, refined to match the uploaded reference PDFs once the fixed JSON schema is provided.

- **Variables:** prompts reference variables as `{{NAME}}` (case-insensitive). Job title and description are entered on the Processing screen for each run. Variables a prompt doesn't reference are appended to the request automatically. Unknown placeholders are rejected when you save.
- **Chaining steps:** `{{TOOLS_EXTRACTION}}` is replaced with Step 1's validated output exactly as returned (e.g. `{"job_extracted_tools": [{"name": "Python", "score": 98}, …]}`), so its shape is whatever Step 1's expected output defines. The Step 2 editor shows that shape under "What {{TOOLS_EXTRACTION}} contains".
- **Output contracts (enforced in code):** Step 1 must return `{"job_extracted_tools": [{"name", "score"}]}` (an empty list is valid). Step 2 must return `resume_stack` (`[{"name", "score"}]`), `engineering_domain`, `role_specialization`, `frameworks` (stack name → technologies) and optionally `experience_years`. These are checked on top of the prompt's own expected output, extra fields are kept, and the complete JSON is stored as returned. The prompt editor shows each step's required fields.
- **Saved per job (processing run):** Step 1 → `job_extracted_tools` (name, integer score). Step 2 → `job_resume_stacks` (stack name, integer score, linked to the base resume whose *stack label* matches, compared case- and punctuation-insensitively, e.g. "Python Developer" = `python_developer`) and `processing_runs.experience_years` (integer; text like "5+ years" → 5; missing → 0). Each step's records are written in the same transaction that marks it completed and are replaced on re-run, so there are no duplicates or partial results; a failed step never touches another step's results.
- **Expected output:** either a **JSON Schema** (sent to the model and used for validation) or an **example JSON** (its structure is enforced). Invalid responses get one automatic correction attempt; after that the step fails with the validation details.
- **Adding a step:** create a `StepDefinition` in `services/processing/steps/` and register it in `services/processing/registry.ts`. The pipeline, UI and prompt editor pick it up automatically.

Code: `services/processing/` (registry, pipeline, repository, steps), `services/prompts/PromptService.ts`, `services/resumes/ResumeService.ts`, `prisma/schema.prisma` + `lib/database/prisma.ts` (Prisma client), `lib/outputSchema.ts`, `lib/promptTemplate.ts`.

### Data

Prompts, resumes, profiles, engineering domains and processing runs are stored in **PostgreSQL via Prisma ORM**. The data model lives in `prisma/schema.prisma` and the connection is read from `DATABASE_URL`. Apply the schema to a database with `npx prisma migrate deploy`; for a fresh database, seed the predefined engineering domains and a default `admin` / `admin` login with `npx prisma db seed`. API keys are never stored.

## How it works (Quick Generate)

`POST /api/resume/generate` streams real workflow stages as NDJSON:

1. **Reading base resume**: structured, verbatim extraction of your resume (runs concurrently with 2)
2. **Analyzing job description**: title, seniority, requirements by importance, ATS keywords
3. **Matching technical skills**: matching, transferable, and missing skills; relevance of each role
4. **Optimizing resume content**: rewrite with per-role bullet targets for two pages, a deterministic fact check with one correction pass, then **two-page fitting**:
   - The resume PDF is rendered and measured from its real text positions (page count, fill of page 2).
   - Typography is chosen within readable ranges (body 10.5–11pt, name 22–26pt, headings 12–13pt) as large as still fits in two pages. Margins never change.
   - If page 2 is under 85% full, the model writes additional grounded bullets for specific roles (up to 3 rounds). On overflow, the least relevant bullets are trimmed, older/low-relevance roles first and documented figures last.
   - Every bullet passes code guards: vague claimed outcomes ("…, enhancing user experience") are stripped, and bullets with figures, technologies or domain claims absent from the base resume are rejected.
   - A resume whose source genuinely can't support two full pages ends up shorter rather than padded.
   - The preview marks bullets that elaborate on documented work (not in the PDF) so you can review them.
5. **Writing cover letter**
6. **Generating PDF documents**: `@react-pdf/renderer` with embedded Carlito (Calibri-metric, OFL)

Company names, job titles, dates, education, and certifications are copied from the parsed resume, never from the rewriting step. Keyword coverage is computed deterministically from the final document. It is an indicator, not an ATS score.

### Code layout

```
app/api/resume/parse      upload → text extraction (PDF/DOCX/TXT)
app/api/resume/generate   streaming optimization workflow
app/api/documents/[id]    PDF / ZIP downloads (random UUID, expiring)
app/api/health            liveness check (request-time, no-store): {status, ai, database, uptimeSeconds, timestamp}
app/api/prompts           prompt CRUD (+ PATCH enable/disable) and step readiness
app/api/resumes           base resume CRUD
app/api/processing        start/list runs, get/delete a run, retry a failed run
components/resume/        UI
lib/prompts/              all prompts, separate from logic
lib/schemas.ts            zod schemas for every AI response
services/ai/              provider abstraction (AIProvider interface + OpenAI implementation)
services/resume/          parser, analyzer, optimizer, two-page layout fitter, bullet normalizer, fact checker, workflow
services/pdf/             resume + cover letter PDF templates, PDF measurement
services/documents/       in-memory expiring document store
```

### Server startup

On a visitor's first load in a browser session, a modal ("Starting the server… about 1 minute") covers the page and polls `GET /api/health` every 3 seconds until it responds, which handles hosts that sleep idle servers. After a success it is skipped for the rest of the session. After 90 seconds it offers a manual retry and keeps polling.

### Privacy

Resumes are processed in memory and never written to disk. Generated PDFs are kept in server memory for `DOCUMENT_TTL_MINUTES` and then discarded. Logs record only error codes and stages, never document content, contact details, or keys. The document store runs in a single process. For multi-instance or serverless hosting, replace `services/documents/DocumentStore.ts` with a shared store (Redis, or S3 with expiring objects).
