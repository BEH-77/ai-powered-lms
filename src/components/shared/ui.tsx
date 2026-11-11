import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, Star } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { RATING_LABEL, ratingFor, type Rating } from "@/lib/rating";
import { cn } from "@/lib/utils";

// Small building blocks shared by every screen, styled after the wireframes:
// white cards, light-blue rows, pill badges, navy primary buttons.

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
}: {
  title: string;
  subtitle?: string;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link
            href={back.href}
            className="mb-2 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            ← {back.label}
          </Link>
        )}
        <h1 className="text-3xl font-bold tracking-tight text-balance">{title}</h1>
        {subtitle && <p className="mt-1 text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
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
    <section className={cn("rounded-xl border bg-card p-5 shadow-xs", className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="text-lg font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const PILL_TONES = {
  blue: "border-primary/20 bg-primary/10 text-primary",
  green: "border-emerald-200 bg-emerald-50 text-emerald-800",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  neutral: "border-border bg-muted text-foreground/80",
  red: "border-red-200 bg-red-50 text-red-800",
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
      <div className="h-full rounded-full bg-primary" style={{ width: `${shown}%` }} />
    </div>
  );
}

/** Light-blue list row, as used in the wireframe lists. */
export function Row({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border border-primary/15 bg-primary/5 px-3.5 py-2.5 text-sm",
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
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border px-3.5 py-2.5 text-sm transition outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-primary/30",
        active
          ? "border-primary bg-primary/10 font-semibold"
          : "border-primary/15 bg-primary/5",
        className
      )}
    >
      {children}
    </Link>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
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
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {bad}
        </p>
      )}
      {ok && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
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
        variant === "outline" && "bg-card text-primary",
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
