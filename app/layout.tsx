import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { resolveTheme } from "@/lib/auth/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ATS Resume Optimizer",
  description: "Generate ATS-friendly, job-specific resumes and cover letters from your real experience.",
};

// The layout reads the session cookie to resolve the user's theme for the
// initial HTML (no flicker), so every route renders at request time rather than
// being prerendered (Cache Components).
export const instant = false;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Resolve the user's saved theme at request time and render it into the
  // initial HTML so the correct theme paints immediately (no flicker).
  const { theme, preference } = await resolveTheme();
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased ${theme === "dark" ? "dark" : ""}`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <ThemeProvider initialTheme={theme} initialPreference={preference}>{children}</ThemeProvider>
      </body>
    </html>
  );
}
