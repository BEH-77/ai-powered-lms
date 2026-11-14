import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Shows one element in Cedar Hall and another in Winter Quad (both rendered; CSS picks). */
export function ThemeSwap({ cedar, winter }: { cedar: ReactNode; winter: ReactNode }) {
  return (
    <>
      <span className="contents winter:hidden">{cedar}</span>
      <span className="hidden winter:contents">{winter}</span>
    </>
  );
}

/** Cedar Hall mark: the eight-point star of the carved lobby ceiling and floor inlay. */
export function StarMark({ className }: { className?: string }) {
  return (
    // Whole-number coordinates: the smoke test searches page HTML for scores
    // such as "13.5", and SVG decimals would match by accident.
    <svg viewBox="0 0 48 48" aria-hidden className={cn("shrink-0", className)}>
      <path d="M24 2 46 24 24 46 2 24Z" fill="currentColor" />
      <rect x="8" y="8" width="32" height="32" fill="currentColor" />
    </svg>
  );
}

/** Winter Quad mark: a snow-capped gable roof over an ochre wall, like the campus houses. */
export function GableMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={cn("shrink-0", className)}>
      <path d="M24 5 46 24H2Z" fill="currentColor" />
      <rect x="9" y="27" width="30" height="16" fill="var(--ornament)" />
    </svg>
  );
}

/** A small decorative mark for rules and empty states. */
export function Ornament({ className }: { className?: string }) {
  return (
    <ThemeSwap
      cedar={<StarMark className={cn("text-ornament", className)} />}
      winter={
        <span
          aria-hidden
          className={cn("inline-block shrink-0 scale-[0.6] rotate-45 bg-ornament", className)}
        />
      }
    />
  );
}

/** Schola wordmark: the theme's mark + name, as in the wireframes. */
export function Logo({
  className,
  size = "md",
  on = "page",
}: {
  className?: string;
  size?: "md" | "lg";
  /** "sidebar" on the brand surface (sidebar, sign-in panel), "page" elsewhere. */
  on?: "page" | "sidebar";
}) {
  const markSize = size === "lg" ? "size-6" : "size-5";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5 font-heading",
        on === "sidebar" ? "text-sidebar-foreground" : "text-primary winter:text-foreground",
        size === "lg" ? "text-[28px] tracking-[0.04em]" : "text-[22px]",
        className
      )}
    >
      <ThemeSwap
        cedar={<StarMark className={cn("text-ornament", markSize)} />}
        winter={
          <GableMark
            className={cn(markSize, on === "sidebar" ? "text-sidebar-primary" : "text-primary")}
          />
        }
      />
      {size === "lg" ? "SCHOLA" : "Schola"}
    </span>
  );
}

/** The Al Akhawayn University crest, in the colour of the text around it. */
export function Crest({ className }: { className?: string }) {
  return <span role="img" aria-label="Al Akhawayn University" className={cn("crest block", className)} />;
}
