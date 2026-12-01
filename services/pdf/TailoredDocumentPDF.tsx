import "server-only";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { DocumentType } from "@/types/documents";
import { PDF_FONT_FAMILY, getPageSize, registerPdfFonts, serializeRender } from "./fonts";

/**
 * Dedicated, deterministic PDF component for tailored resumes and cover letters.
 * It renders the tailored JSON (produced by Step 3 / Step 4) through the NPM
 * package only — no AI is involved and the JSON is never modified here.
 *
 * SCAFFOLD: this is a schema-agnostic, ATS-friendly single-column layout that
 * works for any JSON shape. Once the fixed JSON schema and the reference PDFs
 * (PDF Layout screen) are provided, the visual layout/colors are refined here
 * to match them; the surrounding wiring (Step 3/4 → component → stored PDF)
 * stays the same.
 */

const MARGINS = { top: 46, bottom: 46, left: 54, right: 54 };

const styles = StyleSheet.create({
  page: {
    fontFamily: PDF_FONT_FAMILY,
    fontSize: 10.5,
    lineHeight: 1.4,
    color: "#1f2937",
    paddingTop: MARGINS.top,
    paddingBottom: MARGINS.bottom,
    paddingLeft: MARGINS.left,
    paddingRight: MARGINS.right,
  },
  title: { fontSize: 20, fontWeight: 700, color: "#111827" },
  subtitle: { fontSize: 10, color: "#6b7280", marginBottom: 10, textTransform: "uppercase", letterSpacing: 0.6 },
  sectionHeading: {
    fontSize: 11.5,
    fontWeight: 700,
    color: "#111827",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 12,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: "#d1d5db",
    paddingBottom: 2,
  },
  paragraph: { marginBottom: 3 },
  key: { fontWeight: 700, color: "#111827" },
  subKey: { fontWeight: 700, color: "#374151", marginBottom: 2 },
  nested: { marginLeft: 10, marginTop: 2, marginBottom: 3 },
  arrayItem: { marginBottom: 4 },
  bulletRow: { flexDirection: "row", marginBottom: 2 },
  bulletDot: { width: 10 },
  bulletText: { flex: 1 },
});

function humanizeKey(key: string): string {
  return key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function isPrimitive(value: unknown): value is string | number | boolean | null {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function primitiveText(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

/** Pull a display name from common keys for the document header. */
function headerName(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const obj = data as Record<string, unknown>;
  for (const key of ["name", "full_name", "fullName", "candidate_name", "candidateName"]) {
    if (typeof obj[key] === "string" && obj[key]) return obj[key] as string;
  }
  const basics = obj.basics as Record<string, unknown> | undefined;
  if (basics && typeof basics.name === "string" && basics.name) return basics.name;
  return null;
}

function renderNode(value: unknown, depth: number): ReactNode {
  if (depth > 8) return <Text style={styles.paragraph}>{JSON.stringify(value)}</Text>;

  if (isPrimitive(value)) return <Text style={styles.paragraph}>{primitiveText(value)}</Text>;

  if (Array.isArray(value)) {
    if (value.every(isPrimitive)) {
      return (
        <View>
          {value.map((item, index) => (
            <View key={index} style={styles.bulletRow}>
              <Text style={styles.bulletDot}>•</Text>
              <Text style={styles.bulletText}>{primitiveText(item)}</Text>
            </View>
          ))}
        </View>
      );
    }
    return (
      <View>
        {value.map((item, index) => (
          <View key={index} style={styles.arrayItem}>
            {renderNode(item, depth + 1)}
          </View>
        ))}
      </View>
    );
  }

  const entries = Object.entries(value as Record<string, unknown>);
  return (
    <View>
      {entries.map(([key, child]) =>
        isPrimitive(child) ? (
          <Text key={key} style={styles.paragraph}>
            <Text style={styles.key}>{humanizeKey(key)}: </Text>
            {primitiveText(child)}
          </Text>
        ) : (
          <View key={key} style={styles.nested}>
            <Text style={styles.subKey}>{humanizeKey(key)}</Text>
            {renderNode(child, depth + 1)}
          </View>
        ),
      )}
    </View>
  );
}

function JsonDocument({ type, data }: { type: DocumentType; data: unknown }) {
  const title = headerName(data) ?? (type === "resume" ? "Resume" : "Cover Letter");
  const isObject = data != null && typeof data === "object" && !Array.isArray(data);
  return (
    <Document>
      <Page size={getPageSize()} style={styles.page}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{type === "resume" ? "Tailored Resume" : "Tailored Cover Letter"}</Text>
        {isObject
          ? Object.entries(data as Record<string, unknown>).map(([key, value]) => (
              <View key={key}>
                <Text style={styles.sectionHeading}>{humanizeKey(key)}</Text>
                {renderNode(value, 1)}
              </View>
            ))
          : renderNode(data, 1)}
      </Page>
    </Document>
  );
}

/** Render a tailored document JSON to a PDF buffer (serialized, never concurrent). */
export async function generateTailoredPdf(type: DocumentType, data: unknown): Promise<Buffer> {
  registerPdfFonts();
  return serializeRender(() => renderToBuffer(<JsonDocument type={type} data={data} />));
}
