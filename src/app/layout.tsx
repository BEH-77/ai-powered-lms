import type { Metadata } from "next";
import {
  Fraunces,
  Geist_Mono,
  Instrument_Sans,
  Instrument_Serif,
  Manrope,
} from "next/font/google";
import { CampusBackdrop } from "@/components/backdrop/campus-backdrop";
import { ENTER_SCRIPT } from "@/lib/depth";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

// Cedar Hall (default): Fraunces headings over Instrument Sans.
const instrumentSans = Instrument_Sans({ variable: "--font-instrument-sans", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], axes: ["opsz"] });

// Winter Quad: Instrument Serif headings over Manrope. Not preloaded, so the
// default theme downloads only its own fonts.
const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  preload: false,
});
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], preload: false });

// Page titles and heroes use each theme's serif in sentence case (design v3);
// the capital grotesque (Archivo) is no longer loaded. All fonts here are
// under the SIL Open Font License 1.1 and self-hosted by next/font.

const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Schola",
  description: "AI-powered learning, built around your courses",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const fonts = [instrumentSans, fraunces, instrumentSerif, manrope, geistMono]
    .map((font) => font.variable)
    .join(" ");
  // suppressHydrationWarning: THEME_SCRIPT sets data-theme/data-mode on <html>
  // before React loads, and browser extensions (Grammarly, password managers,
  // etc.) add attributes to <html>/<body>. Only attributes of these two tags
  // are ignored, not their children.
  return (
    <html lang="en" className={`${fonts} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* The first app page after sign-in settles in from the 3D view (src/lib/depth.ts). */}
        <script dangerouslySetInnerHTML={{ __html: ENTER_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {/* The page background: one fixed layer for every page (the panels scroll over it). */}
        <CampusBackdrop />
        {children}
      </body>
    </html>
  );
}
