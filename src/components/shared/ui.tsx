import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, Star } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ThemedPhoto, type CampusPhotoName } from "@/components/layout/campus-photo";
import { RATING_LABEL, ratingFor, type Rating } from "@/lib/rating";
import { cn } from "@/lib/utils";

// Small building blocks shared by every screen. The layout follows the
// wireframes; colours, type, corners, shadows and photos come from the
// active theme (Cedar Hall or Winter Quad, see globals.css).

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
  photo,
  meta,
}: {
  title: string;
  subtitle?: string;
  back?: { href: string; label: string };
  actions?: ReactNode;
  /** Turns the header into a welcome banner with the theme's campus photo (home pages). */
  photo?: "studentHome" | "instructorHome";
  /** A short line of facts under the subtitle, e.g. "3 courses · next assessment in 3 days". */
  meta?: ReactNode;
}) {
  if (photo) return <WelcomeBanner title={title} subtitle={subtitle} place={photo} meta={meta} />;
  return (
    // On the shell glass, so the title reads over the campus background.
    <header className="mb-page flex flex-wrap items-end justify-between gap-x-6 gap-y-4 rounded-xl border glass-shell px-6 py-6 shadow-card sm:px-8 sm:py-7">
      <div className="min-w-0">
        {back && (
          <Link
            href={back.href}
            className="group mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            <span aria-hidden className="transition-transform duration-(--motion-dur-quick) ease-enter group-hover:-translate-x-0.5">
              ←
            </span>
            {back.label}
          </Link>
        )}
        <h1 className="text-title">{title}</h1>
        {subtitle && <p className="mt-2 max-w-prose text-muted-foreground">{subtitle}</p>}
        {meta && <div className="num mt-3 text-sm text-muted-foreground">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Widest a photo is shown in a banner (about 220 px tall), so it is never enlarged. */
const BANNER_MAX_WIDTH: Record<CampusPhotoName, string> = {
  "campus-snow": "lg:max-w-[600px]",
  "lobby-ceiling": "lg:max-w-[370px]",
  "lobby-chairs": "lg:max-w-[370px]",
  "campus-tower": "lg:max-w-[370px]",
  lobby: "lg:max-w-[300px]",
};

/** Home page greeting on the brand surface, with the theme's campus photo on the right. */
function WelcomeBanner({
  title,
  subtitle,
  place,
  meta,
}: {
  title: string;
  subtitle?: string;
  place: "studentHome" | "instructorHome";
  meta?: ReactNode;
}) {
  return (
    <header className="relative isolate mb-page overflow-hidden rounded-xl border glass-shell text-sidebar-foreground shadow-card">
      <div aria-hidden className="absolute inset-0 -z-10 pattern" />
      {/* Wide screens only (the campus background already shows on phones): the
          photo fills the right side, never wider than the file itself, and
          fades out before the text column, which keeps the text at 4.5:1. */}
      <ThemedPhoto
        place={place}
        sizes="(min-width: 1024px) 600px, 0px"
        className="size-full"
        frame={(name, image) => (
          <span
            className={cn(
              "absolute inset-y-0 right-0 -z-20 hidden w-[56%] mask-l-from-50% mask-l-to-100% lg:block",
              BANNER_MAX_WIDTH[name]
            )}
          >
            {image}
            <span className="absolute inset-0 hidden bg-gradient-to-r from-sidebar/80 via-sidebar/20 via-45% to-transparent lg:block" />
          </span>
        )}
      />
      <div className="px-6 py-7 sm:px-8 sm:py-9 lg:max-w-[min(36rem,48%)]">
        <h1 className="text-title">{title}</h1>
        {subtitle && <p className="mt-2 text-sidebar-muted">{subtitle}</p>}
        {meta && <div className="num mt-6 border-t border-sidebar-border pt-4 text-sm text-sidebar-muted">{meta}</div>}
      </div>
    </header>
  );
}

export function Card({
  title,
  action,
  className,
  children,
}: {
  title?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    // data-tilt: leans towards a mouse inside the app (card-tilt.ts). The
    // glare is the light on the glass, under the text (isolate + z-index -1);
    // the rim is the edge nearest the cursor catching it (globals.css).
    <section
      data-tilt
      className={cn("reveal relative isolate rounded-xl border glass-card p-5 shadow-card sm:p-sheet", className)}
    >
      <span aria-hidden className="tilt-glare">
        <span />
      </span>
      <span aria-hidden className="tilt-rim">
        <span />
      </span>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="text-section">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

// Tones keep their original names; "blue" is the theme's info colour (the
// grey-blue winter sky), so Strong, Okay and Weak stay three distinct hues.
// Quiet tags (design v3): a soft fill, no outline, so a row of them reads as
// labels rather than buttons.
const PILL_TONES = {
  blue: "bg-info-soft text-info-ink",
  green: "bg-ok-soft text-ok-ink",
  amber: "bg-warn-soft text-warn-ink",
  neutral: "bg-muted text-foreground/80",
  red: "bg-danger-soft text-danger-ink",
} as const;

export type PillTone = keyof typeof PILL_TONES;

export function Pill({
  tone = "blue",
  className,
  children,
}: {
  tone?: PillTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "num inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        PILL_TONES[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

const RATING_TONE: Record<Rating, PillTone> = { STRONG: "green", OKAY: "blue", WEAK: "amber" };

/** Strong / Okay / Weak badge. Pass a 0–100 value or a rating; null = not rated. */
export function RatingBadge({ value, rating }: { value?: number | null; rating?: Rating | null }) {
  const resolved = rating ?? (value == null ? null : ratingFor(value));
  if (!resolved) return <Pill tone="neutral">Not rated yet</Pill>;
  return <Pill tone={RATING_TONE[resolved]}>{RATING_LABEL[resolved]}</Pill>;
}

/** Horizontal bar for a 0–100 value. */
export function Meter({
  value,
  label,
  className,
}: {
  value: number | null;
  label: string;
  className?: string;
}) {
  const shown = value == null ? 0 : Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={shown}
      aria-valuetext={value == null ? "Not rated yet" : `${shown} out of 100`}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-foreground/10", className)}
    >
      <div
        className="motion-grow h-full rounded-full bg-primary"
        style={{ width: `${shown}%` }}
      />
    </div>
  );
}

/**
 * A share against a limit, e.g. 63% weak where alerts start above 40%: the
 * fill, and a tick at the limit. Decorative: the numbers are in the text beside it.
 */
export function ThresholdBar({
  value,
  threshold,
  className,
}: {
  value: number;
  threshold: number;
  className?: string;
}) {
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  return (
    <div aria-hidden className={cn("relative h-1.5 w-full rounded-full bg-foreground/10", className)}>
      <div className="motion-grow h-full rounded-full bg-ornament" style={{ width: `${clamp(value)}%` }} />
      <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-foreground/55" style={{ left: `${clamp(threshold)}%` }} />
    </div>
  );
}

/** A list row, as used in the wireframe lists: one ruled line of a ledger. */
export function Row({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border/80 px-1 py-3 text-sm [&:last-child:not(li>*)]:border-b-0 [li:last-child>&]:border-b-0",
        className
      )}
    >
      {children}
    </div>
  );
}

/** A whole row that is a link. */
export function RowLink({
  href,
  active,
  className,
  children,
}: {
  href: string;
  active?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        // A ruled ledger line; hover tints it, the current one carries a bar.
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-md border-b border-border/80 px-3 py-3 text-sm outline-none transition-colors active:bg-primary/10 focus-visible:ring-3 focus-visible:ring-primary/30 [&:last-child:not(li>*)]:border-b-0 [li:last-child>&]:border-b-0",
        active
          ? "bg-primary/10 font-semibold shadow-[inset_3px_0_0_var(--primary)]"
          : "hover:bg-primary/5",
        className
      )}
    >
      {children}
    </Link>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg bg-muted/70 px-4 py-4 text-sm text-muted-foreground">
      <p className="font-heading text-base text-foreground">{title}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}

/** Star shown next to concepts the instructor marked as emphasized (FR-011). */
export function EmphasisStar() {
  return (
    <span title="Emphasized by your instructor" className="inline-flex">
      <Star className="size-3.5 fill-primary text-primary" aria-hidden />
      <span className="sr-only">Emphasized by the instructor: </span>
    </span>
  );
}

/** Success / error banner fed from ?notice= and ?error= after a form submit. */
export function Flash({ notice, error }: { notice?: string | string[]; error?: string | string[] }) {
  const ok = typeof notice === "string" ? notice : undefined;
  const bad = typeof error === "string" ? error : undefined;
  if (!ok && !bad) return null;
  return (
    <div className="mb-6 space-y-2">
      {bad && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger-ink"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {bad}
        </p>
      )}
      {ok && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-ok-line bg-ok-soft px-4 py-3 text-sm text-ok-ink"
        >
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          {ok}
        </p>
      )}
    </div>
  );
}

export const BUTTON_SIZE = "h-10 px-4 text-sm font-semibold";

/** A link that looks like a button. */
export function LinkButton({
  variant = "default",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: "default" | "outline" }) {
  return (
    <Link
      {...props}
      className={cn(
        buttonVariants({ variant }),
        BUTTON_SIZE,
        "motion-lift",
        variant === "outline" && "bg-card text-primary hover:border-primary/40 hover:bg-primary/5 hover:text-primary",
        className
      )}
    />
  );
}

export const inputClass =
  "w-full rounded-md border border-input bg-card px-3 py-2 text-sm outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/80 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20 disabled:opacity-60";

export function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Reads one string value from Next.js searchParams. */
export function param(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
