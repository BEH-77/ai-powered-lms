import type { Metadata } from "next";
import {
  Archivo,
  Fraunces,
  Geist_Mono,
  Instrument_Sans,
  Instrument_Serif,
  Manrope,
} from "next/font/google";
import { CampusBackdrop } from "@/components/backdrop/campus-backdrop";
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

// Both themes: page titles and heroes in a heavy, slightly wide grotesque,
// set in capitals at poster scale (after the "Show" reference).
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });

const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Schola",
  description: "AI-powered learning, built around your courses",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const fonts = [archivo, instrumentSans, fraunces, instrumentSerif, manrope, geistMono]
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
      </head>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {/* The page background: one fixed layer for every page (the panels scroll over it). */}
        <CampusBackdrop />
        {children}
      </body>
    </html>
  );
}
