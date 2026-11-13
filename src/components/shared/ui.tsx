import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, Star } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ThemedPhoto, type CampusPhotoName } from "@/components/layout/campus-photo";
import { Ornament } from "@/components/layout/logo";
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
}: {
  title: string;
  subtitle?: string;
  back?: { href: string; label: string };
  actions?: ReactNode;
  /** Turns the header into a welcome banner with the theme's campus photo (home pages). */
  photo?: "studentHome" | "instructorHome";
}) {
  if (photo) return <WelcomeBanner title={title} subtitle={subtitle} place={photo} />;
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link
            href={back.href}
            className="group mb-2 inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            <span aria-hidden className="transition-transform group-hover:-translate-x-0.5">
              ←
            </span>
            {back.label}
          </Link>
        )}
        <h1 className="text-[2.35rem] text-balance">{title}</h1>
        {subtitle && <p className="mt-1.5 text-muted-foreground">{subtitle}</p>}
        <InlayRule />
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** A short ornament line, like the dark inlay in the lobby floor or a snow-line. */
function InlayRule() {
  return (
    <div aria-hidden className="mt-4 flex items-center gap-2">
      <Ornament className="size-3" />
      <span className="h-px w-14 bg-gradient-to-r from-ornament/70 to-transparent" />
    </div>
  );
}

/**
 * Kinetic hero type: the title repeated as a huge outline, cropped by the
 * banner's bottom edge and drifting slowly sideways (still with reduced motion).
 * For brand surfaces (banner, sign-in panel): the outline takes their text colour.
 * Decorative: hidden from screen readers, faint enough to leave the text at 4.5:1.
 */
export function TitleEcho({ text }: { text: string }) {
  const line = `${text} · `.repeat(4);
  return (
    <span aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-[0.32em] -z-10 overflow-hidden text-[7.5rem] select-none">
      <span className="display-title motion-drift block w-max whitespace-nowrap text-transparent opacity-[0.14] [-webkit-text-stroke:1.5px_var(--sidebar-foreground)]">
        {line}
        {line}
      </span>
    </span>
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
}: {
  title: string;
  subtitle?: string;
  place: "studentHome" | "instructorHome";
}) {
  return (
    // data-backdrop: this page shows the campus backdrop more strongly (globals.css).
    <header
      data-backdrop="vivid"
      className="relative isolate mb-8 overflow-hidden rounded-2xl border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-card"
    >
      <div aria-hidden className="absolute inset-0 -z-10 pattern" />
      {/* Narrow screens: the photo is a faint texture behind the text. Wide
          screens: it fills the right side, never wider than the file itself,
          and fades into the brand colour under a veil that keeps the text at 4.5:1. */}
      <ThemedPhoto
        place={place}
        sizes="(min-width: 1024px) 600px, 100vw"
        className="size-full object-cover opacity-20 lg:opacity-100"
        frame={(name, image) => (
          <span
            className={cn(
              "absolute inset-0 -z-20 lg:left-auto lg:w-[60%] lg:mask-l-from-50% lg:mask-l-to-100%",
              BANNER_MAX_WIDTH[name]
            )}
          >
            {image}
            <span className="absolute inset-0 hidden bg-gradient-to-r from-sidebar/80 via-sidebar/20 via-45% to-transparent lg:block" />
          </span>
        )}
      />
      <TitleEcho text={title} />
      <div className="px-6 py-9 sm:px-9 sm:py-11 lg:max-w-[min(36rem,56%)]">
        <h1 className="text-[clamp(2.4rem,4.2vw,3.6rem)] text-balance">{title}</h1>
        {subtitle && <p className="mt-2 text-sidebar-foreground/85">{subtitle}</p>}
        <div aria-hidden className="mt-5 flex items-center gap-2 text-sidebar-primary">
          <Ornament className="size-3" />
          <span className="h-px w-16 bg-gradient-to-r from-sidebar-primary/80 to-transparent" />
        </div>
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
    <section className={cn("rounded-2xl border bg-card p-5 shadow-card sm:p-6", className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="text-xl leading-snug">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

// Tones keep their original names; "blue" is the theme's info colour (the
// grey-blue winter sky), so Strong, Okay and Weak stay three distinct hues.
const PILL_TONES = {
  blue: "border-info-line bg-info-soft text-info-ink",
  green: "border-ok-line bg-ok-soft text-ok-ink",
  amber: "border-warn-line bg-warn-soft text-warn-ink",
  neutral: "border-border bg-muted text-foreground/80",
  red: "border-danger-line bg-danger-soft text-danger-ink",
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
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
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
      className={cn("h-2 w-full overflow-hidden rounded-full bg-primary/10", className)}
    >
      <div
        className="motion-grow h-full rounded-full bg-gradient-to-r from-primary to-[color-mix(in_oklch,var(--primary),var(--ornament)_35%)]"
        style={{ width: `${shown}%` }}
      />
    </div>
  );
}

/** A list row, as used in the wireframe lists: a marble-cream strip inside a card. */
export function Row({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border bg-background px-3.5 py-2.5 text-sm",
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
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border px-3.5 py-2.5 text-sm transition duration-200 outline-none hover:border-primary/40 hover:bg-primary/5 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-primary/30",
        active
          ? "border-primary bg-primary/10 font-semibold"
          : "bg-background",
        className
      )}
    >
      {children}
    </Link>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-input/60 bg-background/60 px-4 py-7 text-center text-sm text-muted-foreground">
      <span className="mb-2.5 flex justify-center">
        <Ornament className="size-4 opacity-70" />
      </span>
      <p className="font-medium text-foreground">{title}</p>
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
        variant === "outline" && "bg-card text-primary hover:border-primary/40 hover:bg-primary/5 hover:text-primary",
        className
      )}
    />
  );
}

export const inputClass =
  "w-full rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none transition placeholder:text-muted-foreground/80 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20 disabled:opacity-60";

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
