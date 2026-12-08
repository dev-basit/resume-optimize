import "server-only";
import { Document, Link, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ComponentProps, ReactNode } from "react";

type ViewStyle = ComponentProps<typeof View>["style"];
import type { DocumentType } from "@/types/documents";
import { PDF_FONT_FAMILY, registerPdfFonts, serializeRender } from "./fonts";

/**
 * Deterministic PDF renderer for tailored resumes and cover letters. It renders
 * the tailored JSON (Step 3 / Step 4 Part A) through @react-pdf/renderer only —
 * no AI, and the JSON content is never modified here.
 *
 * The layout reproduces the uploaded reference PDFs (PDF Layout screen): A4,
 * ~34pt margins, Carlito (metric-compatible with Calibri), a navy header and
 * section headings, and the exact type sizes/colors measured from those files.
 * Only the content changes per document; the visual design stays fixed.
 */

// Colors measured from the uploaded reference PDFs.
const NAVY = "#1f3a5f"; // name, section headings, heading rule
const INK = "#1a1a1a"; // body text and links (dark, underlined)
const GRAY = "#444444"; // labels and italic subtext

// Keep a heading attached to the content that follows it: if at least this much
// space isn't available below the heading on the current page, react-pdf moves
// the heading to the next page (self-limiting — a heading whose whole content
// fits is never pushed). Stops a heading being stranded on the last line.
const SECTION_HEADING_KEEP = 54; // section headings (a few lines of content)
const SUBHEADING_KEEP = 40; // entry / degree headers (sub-line + first lines)

const styles = StyleSheet.create({
  page: {
    fontFamily: PDF_FONT_FAMILY,
    fontSize: 10.5,
    lineHeight: 1.3,
    color: INK,
    paddingTop: 36,
    paddingBottom: 42,
    paddingLeft: 34,
    paddingRight: 34,
    // Disable OpenType ligatures (fi, fl, ff, contextual 't'…). Carlito's ligature
    // glyphs carry no multi-char ToUnicode mapping, so leaving them on corrupts the
    // PDF text layer ("Software" -> "Sofware"), breaking copy-paste and, critically,
    // ATS keyword parsing. Off = clean 1:1 text layer, matching the reference PDFs.
    fontFeatureSettings: { liga: 0, clig: 0, dlig: 0, calt: 0 },
  },

  // Header. Explicit lineHeight is required on the large header text: react-pdf
  // resolves the page's unitless lineHeight against the base font size and
  // inherits it as an absolute value, which would be too short for 23/13pt here
  // (the name and title would overlap).
  name: { fontSize: 23, fontWeight: 700, color: NAVY, lineHeight: 1.15 },
  title: { fontSize: 13, color: INK, lineHeight: 1.3, marginTop: 1 },
  contact: { fontSize: 10.5, color: GRAY, lineHeight: 1.3 },
  link: { color: INK, textDecoration: "underline" },
  centered: { textAlign: "center" },

  // Sections
  sectionHeading: {
    fontSize: 12.5,
    fontWeight: 700,
    color: NAVY,
    textTransform: "uppercase",
    marginTop: 13,
    marginBottom: 5,
    paddingBottom: 2,
    borderBottomWidth: 1,
    borderBottomColor: NAVY,
  },
  paragraph: { fontSize: 10.5, color: INK, lineHeight: 1.3, textAlign: "justify" },
  bold: { fontWeight: 700 },
  italicGray: { fontStyle: "italic", color: GRAY },

  skillRow: { fontSize: 10.5, color: INK, lineHeight: 1.3, marginBottom: 2 },

  entry: { marginBottom: 7 },
  entryHeadRow: { flexDirection: "row", justifyContent: "space-between" },
  entryTitle: { flex: 1, paddingRight: 10, fontSize: 10.5, fontWeight: 700, color: INK },
  entryDates: { fontSize: 10.5, fontWeight: 700, color: INK },
  entrySub: { fontSize: 10.5, fontStyle: "italic", color: GRAY, marginTop: 1, marginBottom: 3 },

  projectTitle: { fontSize: 10.5, fontWeight: 700, color: INK, marginTop: 6 },
  projectLinks: { fontSize: 10.5, color: GRAY, marginTop: 1 },
  projectTech: { fontSize: 10.5, color: INK, marginTop: 1, marginBottom: 1, lineHeight: 1.3 },

  bulletRow: { flexDirection: "row", marginTop: 2 },
  bulletDot: { width: 12, fontSize: 10.5, color: INK },
  bulletText: { flex: 1, fontSize: 10.5, color: INK, lineHeight: 1.3, textAlign: "justify" },

  // Cover letter
  clSubject: { fontSize: 11.5, fontWeight: 700, color: INK, marginTop: 20 },
  clGreeting: { fontSize: 11, color: INK, marginTop: 12 },
  clParagraph: { fontSize: 11, color: INK, marginTop: 12, lineHeight: 1.32 },
  clClosing: { fontSize: 11, color: INK, marginTop: 12 },
  clSignName: { fontSize: 11, fontWeight: 700, color: INK, marginTop: 10 },
  clSignTitle: { fontSize: 11, color: INK },
});

/* ----------------------------- value helpers ----------------------------- */

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value);
}
function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
function get(obj: Record<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) if (k in obj) return obj[k];
  return undefined;
}
/** Case/format-insensitive lookup (handles "Professional Summary" vs "professional_summary"). */
function getLoose(obj: Record<string, unknown>, ...candidates: string[]): unknown {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const want = new Set(candidates.map(norm));
  for (const [k, v] of Object.entries(obj)) if (want.has(norm(k))) return v;
  return undefined;
}
function joinNonEmpty(parts: (string | undefined)[], sep: string): string {
  return parts.map((p) => (p ?? "").trim()).filter(Boolean).join(sep);
}

/* ------------------------------- primitives ------------------------------- */

function Bullet({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={[styles.bulletRow, style]} wrap={false}>
      <Text style={styles.bulletDot}>•</Text>
      <Text style={styles.bulletText}>{children}</Text>
    </View>
  );
}

/** A label + URL link rendered inline (label gray, URL dark underlined). */
function LabeledLink({ label, url, href }: { label?: string; url: string; href?: string }) {
  return (
    <>
      {label ? <Text>{label} </Text> : null}
      <Link style={styles.link} src={href ?? url}>
        {url}
      </Link>
    </>
  );
}

/* --------------------------------- resume --------------------------------- */

function ResumeHeader({ info }: { info: Record<string, unknown> }) {
  const name = asString(get(info, "name"));
  const title = asString(get(info, "title"));
  const email = asString(get(info, "email"));
  const phone = asString(get(info, "phone"));
  const location = asString(get(info, "location"));
  const links = asObject(get(info, "links"));
  const portfolio = asString(get(links, "portfolio", "website"));
  const linkedin = asString(get(links, "linkedin"));
  const github = asString(get(links, "github"));
  const medium = asString(get(links, "medium"));

  return (
    <View>
      {name ? <Text style={[styles.name, styles.centered]}>{name}</Text> : null}
      {title ? <Text style={[styles.title, styles.centered]}>{title}</Text> : null}

      {location || email || phone ? (
        <Text style={[styles.contact, styles.centered, { marginTop: 3 }]}>
          {location ? <Text>{location}</Text> : null}
          {location && email ? <Text> | </Text> : null}
          {email ? (
            <Link style={styles.link} src={`mailto:${email}`}>
              {email}
            </Link>
          ) : null}
          {(location || email) && phone ? <Text> | </Text> : null}
          {phone ? <Text>{phone}</Text> : null}
        </Text>
      ) : null}

      {portfolio || linkedin ? (
        <Text style={[styles.contact, styles.centered, { marginTop: 1 }]}>
          {portfolio ? <LabeledLink label="Portfolio:" url={portfolio} /> : null}
          {portfolio && linkedin ? <Text> | </Text> : null}
          {linkedin ? <LabeledLink label="LinkedIn:" url={linkedin} /> : null}
        </Text>
      ) : null}

      {github || medium ? (
        <Text style={[styles.contact, styles.centered, { marginTop: 1 }]}>
          {github ? <LabeledLink label="GitHub:" url={github} /> : null}
          {github && medium ? <Text> | </Text> : null}
          {medium ? <LabeledLink label="Medium:" url={medium} /> : null}
        </Text>
      ) : null}
    </View>
  );
}

/*
 * Section content is emitted as a FLAT list of block elements (not wrapped in a
 * per-section container) so that every heading and sub-heading is a direct Page
 * child. react-pdf's keep-with-next (minPresenceAhead) only moves an element to
 * the next page when it has earlier siblings on the page, so nesting a heading as
 * the first child of a wrapper silently disables it. Margins are reproduced on
 * the flat blocks so the visual spacing is identical to the nested layout.
 */

function skillBlocks(value: unknown, kp: string): ReactNode[] {
  return asArray(value)
    .map((row, i) => {
      const r = asObject(row);
      const category = asString(get(r, "category", "name", "heading"));
      const skills = asArray(get(r, "skills", "items")).map(asString).filter(Boolean);
      if (!category && !skills.length) return null;
      return (
        <Text key={`${kp}-${i}`} style={styles.skillRow}>
          {category ? <Text style={styles.bold}>{category}: </Text> : null}
          {skills.join(", ")}
        </Text>
      );
    })
    .filter(Boolean);
}

function experienceBlocks(value: unknown, kp: string): ReactNode[] {
  const out: ReactNode[] = [];
  asArray(value).forEach((item, i) => {
    const e = asObject(item);
    const jobTitle = asString(get(e, "jobTitle", "title", "role"));
    const company = asString(get(e, "company", "employer"));
    const dates = joinNonEmpty([asString(get(e, "startDate")), asString(get(e, "endDate"))], " – ");
    const location = asString(get(e, "location"));
    const workMode = asString(get(e, "workMode", "work_mode"));
    const sub = workMode ? joinNonEmpty([location], "") + (location ? ` (${workMode})` : workMode) : location;
    const bullets = asArray(get(e, "bullets", "responsibilities")).map(asString).filter(Boolean);
    // The header keeps with its sub-line and first bullet (minPresenceAhead). The
    // 7pt gap the entry container used to provide is carried on the last bullet's
    // marginBottom, so the flattened spacing matches the previous layout exactly.
    out.push(
      <View key={`${kp}-${i}-h`} style={styles.entryHeadRow} minPresenceAhead={SUBHEADING_KEEP}>
        <Text style={styles.entryTitle}>{joinNonEmpty([jobTitle, company], " | ")}</Text>
        {dates ? <Text style={styles.entryDates}>{dates}</Text> : null}
      </View>,
    );
    if (sub) {
      out.push(
        <Text key={`${kp}-${i}-s`} style={styles.entrySub}>
          {sub}
        </Text>,
      );
    }
    bullets.forEach((b, j) =>
      out.push(
        <Bullet key={`${kp}-${i}-b${j}`} style={j === bullets.length - 1 ? { marginBottom: 7 } : undefined}>
          {b}
        </Bullet>,
      ),
    );
  });
  return out;
}

function projectBlocks(value: unknown, kp: string): ReactNode[] {
  // Each project stays together on one page (wrap={false}); the section heading
  // keeps with the first project via minPresenceAhead.
  return asArray(value).map((item, i) => {
    const p = asObject(item);
    const name = asString(get(p, "name", "title"));
    const subtitle = asString(get(p, "subtitle"));
    const urls = asArray(get(p, "urls", "links")).map(asString).filter(Boolean);
    const techStack = asArray(get(p, "techStack", "tech_stack")).map(asString).filter(Boolean);
    const bullets = asArray(get(p, "bullets")).map(asString).filter(Boolean);
    return (
      <View key={`${kp}-${i}`} style={styles.entry} wrap={false}>
        <Text style={styles.projectTitle}>{joinNonEmpty([name, subtitle], " | ")}</Text>
        {urls.length ? (
          <Text style={styles.projectLinks}>
            {urls.map((u, j) => (
              <Text key={j}>
                {j > 0 ? <Text> | </Text> : null}
                <Link style={styles.link} src={u}>
                  {u}
                </Link>
              </Text>
            ))}
          </Text>
        ) : null}
        {techStack.length ? (
          <Text style={styles.projectTech}>
            <Text style={styles.bold}>Tech Stack: </Text>
            {techStack.join(", ")}
          </Text>
        ) : null}
        {bullets.map((b, j) => (
          <Bullet key={j}>{b}</Bullet>
        ))}
      </View>
    );
  });
}

function educationBlocks(value: unknown, kp: string): ReactNode[] {
  // Degree + institution stay together (wrap={false}); the section heading keeps
  // with the first entry via minPresenceAhead.
  return asArray(value).map((item, i) => {
    const e = asObject(item);
    const degree = asString(get(e, "degree"));
    const institution = asString(get(e, "institution", "school"));
    const location = asString(get(e, "location"));
    const dates = joinNonEmpty([asString(get(e, "startDate")), asString(get(e, "endDate"))], " – ");
    const sub = joinNonEmpty([joinNonEmpty([institution, location], ", "), dates], " | ");
    return (
      <View key={`${kp}-${i}`} style={{ marginBottom: 4 }} wrap={false}>
        {degree ? <Text style={[styles.projectTitle, { marginTop: 4 }]}>{degree}</Text> : null}
        {sub ? <Text style={styles.entrySub}>{sub}</Text> : null}
      </View>
    );
  });
}

/** Array of { title, description } rendered as bold-title bullets. */
function titledBulletBlocks(value: unknown, kp: string): ReactNode[] {
  return asArray(value).map((item, i) => {
    const o = asObject(item);
    const title = asString(get(o, "title", "name"));
    const description = asString(get(o, "description", "detail"));
    return (
      <Bullet key={`${kp}-${i}`}>
        {title ? (
          <Text style={styles.bold}>
            {title}
            {description ? ": " : ""}
          </Text>
        ) : null}
        {description}
      </Bullet>
    );
  });
}

/** Classify a resume section by the shape of its value (schema-faithful) and
 *  return its content as a flat list of blocks. */
function sectionBlocks(value: unknown, kp: string): ReactNode[] {
  if (typeof value === "string") {
    return [
      <Text key={`${kp}-p`} style={styles.paragraph}>
        {value}
      </Text>,
    ];
  }

  if (Array.isArray(value)) {
    if (value.every((v) => typeof v === "string")) {
      return value.map((v, i) => <Bullet key={`${kp}-${i}`}>{asString(v)}</Bullet>);
    }
    const first = asObject(value[0]);
    if ("skills" in first || ("category" in first && !("bullets" in first))) return skillBlocks(value, kp);
    if ("jobTitle" in first || "company" in first) return experienceBlocks(value, kp);
    if ("techStack" in first || "tech_stack" in first || ("name" in first && "bullets" in first)) return projectBlocks(value, kp);
    if ("degree" in first || "institution" in first) return educationBlocks(value, kp);
    if ("title" in first || "description" in first) return titledBulletBlocks(value, kp);
    // Unknown array of objects: render each object's primitive fields.
    return asArray(value).map((item, i) => (
      <View key={`${kp}-${i}`} style={{ marginBottom: 4 }} wrap={false}>
        {Object.entries(asObject(item)).map(([k, v]) =>
          typeof v === "string" ? (
            <Text key={k} style={styles.paragraph}>
              <Text style={styles.bold}>{k}: </Text>
              {v}
            </Text>
          ) : null,
        )}
      </View>
    ));
  }

  // Unknown object: render primitive entries.
  return Object.entries(asObject(value))
    .filter(([, v]) => typeof v === "string")
    .map(([k, v]) => (
      <Text key={`${kp}-${k}`} style={styles.paragraph}>
        <Text style={styles.bold}>{k}: </Text>
        {String(v)}
      </Text>
    ));
}

/** Flatten the core_skills value to a single comma-separated line, whatever its
 *  shape (array of strings, a plain string, or objects carrying skill values). */
function coreSkillsLine(value: unknown): string {
  const flatten = (v: unknown): string[] => {
    if (typeof v === "string") return [v];
    if (Array.isArray(v)) return v.flatMap(flatten);
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const skills = get(o, "skills", "items");
      return skills !== undefined ? flatten(skills) : Object.values(o).flatMap(flatten);
    }
    return [];
  };
  return flatten(value).map((s) => s.trim()).filter(Boolean).join(",  ");
}

function ResumeDocument({ data }: { data: Record<string, unknown> }) {
  const info = asObject(getLoose(data, "Personal Info", "personalInfo", "basics", "header"));
  const coreSkills = coreSkillsLine(getLoose(data, "Core Skills", "core_skills", "coreSkills"));
  // Render sections in the JSON's own order, skipping the header block and the
  // core skills block (rendered explicitly below, directly under the header).
  const skipKeyNorm = new Set(["personalinfo", "basics", "header", "coreskills"]);
  const sections = Object.entries(data).filter(
    ([k]) => !skipKeyNorm.has(k.toLowerCase().replace(/[^a-z0-9]+/g, "")),
  );
  // Flat block list under the Page (see note above) so keep-with-next works.
  const blocks: ReactNode[] = [<ResumeHeader key="__header" info={info} />];
  // Core Skills: directly below Profile Information, before Professional Summary.
  if (coreSkills) {
    blocks.push(
      <Text key="__coreskills__h" style={styles.sectionHeading} minPresenceAhead={SECTION_HEADING_KEEP}>
        Core Skills
      </Text>,
      <Text key="__coreskills" style={styles.skillRow}>
        {coreSkills}
      </Text>,
    );
  }
  for (const [key, value] of sections) {
    if (value == null || (Array.isArray(value) && value.length === 0) || value === "") continue;
    blocks.push(
      <Text key={`${key}__h`} style={styles.sectionHeading} minPresenceAhead={SECTION_HEADING_KEEP}>
        {key}
      </Text>,
    );
    blocks.push(...sectionBlocks(value, key));
  }
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {blocks}
      </Page>
    </Document>
  );
}

/* ------------------------------ cover letter ------------------------------ */

// Header/meta keys; every other string field is a body paragraph (in order).
// Note: "Portfolio" is a BODY section here (the portfolio paragraph), while the
// header's portfolio link comes from the separate "Website" field — so
// "portfolio" must NOT be treated as meta.
const CL_META = new Set(["subject", "greeting", "closing", "name", "title", "email", "website", "linkedin", "github", "medium", "phone"]);
const normKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

function CoverLetterHeader({ data, titleOverride }: { data: Record<string, unknown>; titleOverride?: string }) {
  const name = asString(getLoose(data, "Name"));
  // Professional title comes from the tailored resume JSON (passed in) so the
  // header matches the footer; fall back to the cover letter's own Title.
  const title = asString(titleOverride) || asString(getLoose(data, "Title"));
  const email = asString(getLoose(data, "Email"));
  // The portfolio link lives in "Website"; "Portfolio" is a body paragraph here.
  const website = asString(getLoose(data, "Website"));
  const linkedin = asString(getLoose(data, "LinkedIn"));
  const github = asString(getLoose(data, "GitHub"));
  const medium = asString(getLoose(data, "Medium"));
  return (
    <View>
      {name ? <Text style={styles.name}>{name}</Text> : null}
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {email ? (
        <Text style={[styles.contact, { marginTop: 3 }]}>
          <LabeledLink label="Email:" url={email} href={`mailto:${email}`} />
        </Text>
      ) : null}
      {website || linkedin ? (
        <Text style={[styles.contact, { marginTop: 1 }]}>
          {website ? <LabeledLink label="Portfolio:" url={website} /> : null}
          {website && linkedin ? <Text> | </Text> : null}
          {linkedin ? <LabeledLink label="LinkedIn:" url={linkedin} /> : null}
        </Text>
      ) : null}
      {github || medium ? (
        <Text style={[styles.contact, { marginTop: 1 }]}>
          {github ? <LabeledLink label="GitHub:" url={github} /> : null}
          {github && medium ? <Text> | </Text> : null}
          {medium ? <LabeledLink label="Medium:" url={medium} /> : null}
        </Text>
      ) : null}
    </View>
  );
}

function CoverLetterDocument({
  data,
  titleOverride,
  subjectOverride,
}: {
  data: Record<string, unknown>;
  titleOverride?: string;
  subjectOverride?: string;
}) {
  // Subject uses the original job title from the JD (passed in), always prefixed
  // with "Applying for"; fall back to the cover letter's own Subject if none.
  const jobTitle = asString(subjectOverride);
  const applying = jobTitle && !/^applying for\b/i.test(jobTitle) ? `Applying for ${jobTitle}` : jobTitle;
  const subjectValue = applying || asString(getLoose(data, "Subject"));
  // The reference prints "Subject: <value>"; keep a prefix the content already has.
  const subject = subjectValue && !/^subject\s*:/i.test(subjectValue) ? `Subject: ${subjectValue}` : subjectValue;
  const greeting = asString(getLoose(data, "Greeting"));
  const closing = asString(getLoose(data, "Closing"));
  const name = asString(getLoose(data, "Name"));
  // Footer title mirrors the header: tailored resume title, else the cover letter's.
  const title = asString(titleOverride) || asString(getLoose(data, "Title"));
  // Body paragraphs: any non-meta string field, in document order.
  const body = Object.entries(data).filter(([k, v]) => typeof v === "string" && v.trim() && !CL_META.has(normKey(k)));

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <CoverLetterHeader data={data} titleOverride={titleOverride} />
        {subject ? <Text style={styles.clSubject}>{subject}</Text> : null}
        {greeting ? <Text style={styles.clGreeting}>{greeting}</Text> : null}
        {body.map(([key, value]) => (
          <Text key={key} style={styles.clParagraph}>
            {asString(value)}
          </Text>
        ))}
        {closing ? <Text style={styles.clClosing}>{closing}</Text> : null}
        {name ? <Text style={styles.clSignName}>{name}</Text> : null}
        {title ? <Text style={styles.clSignTitle}>{title}</Text> : null}
      </Page>
    </Document>
  );
}

/* -------------------------------- render ---------------------------------- */

/** Render a tailored document JSON to a PDF buffer (serialized, never concurrent).
 *  For a cover letter, `coverLetter.title` (from the tailored resume JSON) sets
 *  the header/footer professional title and `coverLetter.subject` (the original
 *  JD job title) sets the subject line. Ignored for resumes. */
export async function generateTailoredPdf(
  type: DocumentType,
  data: unknown,
  coverLetter?: { title?: string; subject?: string },
): Promise<Buffer> {
  registerPdfFonts();
  const obj = asObject(data);
  const doc =
    type === "resume" ? (
      <ResumeDocument data={obj} />
    ) : (
      <CoverLetterDocument data={obj} titleOverride={coverLetter?.title} subjectOverride={coverLetter?.subject} />
    );
  return serializeRender(() => renderToBuffer(doc));
}
