import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Layout and text building blocks. Pages built from Phase 14 on use these
// (with ui.tsx and form.tsx) instead of their own class names, so spacing,
// colors and type can be restyled here, in one place.

const STACK_GAP = { sm: "space-y-2", md: "space-y-4", lg: "space-y-6" } as const;

/** Children stacked vertically with even spacing. */
export function Stack({
  gap = "md",
  as: Tag = "div",
  children,
}: {
  gap?: keyof typeof STACK_GAP;
  as?: "div" | "ul" | "ol";
  children: ReactNode;
}) {
  return (
    <Tag className={STACK_GAP[gap]}>{children}</Tag>
  );
}

const SPLIT_RATIO = {
  even: "lg:grid-cols-2",
  "main-aside": "lg:grid-cols-[1.5fr_1fr]",
  "aside-main": "lg:grid-cols-[1fr_1.9fr]",
} as const;

/** The two-column page layout of the wireframes; one column on small screens. */
export function Split({
  ratio = "main-aside",
  children,
}: {
  ratio?: keyof typeof SPLIT_RATIO;
  children: ReactNode;
}) {
  return (
    <div className={cn("grid min-w-0 items-start gap-4", SPLIT_RATIO[ratio])}>{children}</div>
  );
}

const JUSTIFY = { start: "justify-start", between: "justify-between", end: "justify-end" } as const;

/** Items in a row that wraps: buttons, pills, a title with its badge. */
export function Inline({
  justify = "start",
  align = "center",
  as: Tag = "div",
  children,
}: {
  justify?: keyof typeof JUSTIFY;
  /** "end" lines a button up with the bottom of a labelled field. */
  align?: "center" | "end";
  as?: "div" | "ul" | "span";
  children: ReactNode;
}) {
  return (
    <Tag
      className={cn(
        "flex flex-wrap gap-x-3 gap-y-2",
        align === "end" ? "items-end" : "items-center",
        JUSTIFY[justify]
      )}
    >
      {children}
    </Tag>
  );
}

const TEXT_TONE = {
  default: "text-foreground",
  muted: "text-muted-foreground",
  primary: "text-primary",
  /** Takes the color of what it sits in, e.g. a callout. */
  inherit: "",
} as const;
const TEXT_SIZE = { xs: "text-xs", sm: "text-sm", base: "text-base" } as const;

/** Body text. `preserve` keeps the line breaks of text someone typed. */
export function Text({
  as: Tag = "p",
  tone = "default",
  size = "sm",
  strong,
  preserve,
  children,
}: {
  as?: "p" | "span" | "div";
  tone?: keyof typeof TEXT_TONE;
  size?: keyof typeof TEXT_SIZE;
  strong?: boolean;
  preserve?: boolean;
  children: ReactNode;
}) {
  return (
    <Tag
      className={cn(
        TEXT_TONE[tone],
        TEXT_SIZE[size],
        strong && "font-semibold",
        preserve && "whitespace-pre-line"
      )}
    >
      {children}
    </Tag>
  );
}

/** Heading of a part inside a card; `divider` draws a line above it. */
export function Subheading({ divider, children }: { divider?: boolean; children: ReactNode }) {
  return <h3 className={cn("font-heading text-base", divider && "border-t pt-4")}>{children}</h3>;
}

/** Label and value pairs, e.g. the details of a published assignment. */
export function DetailList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm sm:gap-x-6">
      {items.map((item) => (
        <Fragment key={item.label}>
          <dt className="font-semibold text-muted-foreground">{item.label}</dt>
          <dd className="min-w-0">{item.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** The text of a list row: a title with an optional second line. */
export function RowText({ title, detail }: { title: ReactNode; detail?: ReactNode }) {
  return (
    // Takes the free width, so a trailing pill or score stays on the right.
    <span className="min-w-0 flex-1">
      <span className="font-semibold">{title}</span>
      {detail && <span className="num block text-xs text-muted-foreground">{detail}</span>}
    </span>
  );
}

/** A text link that opens in a new tab: a course file, an export. */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      {children}
    </a>
  );
}

/** A text link to another page of the app, e.g. the evidence behind an answer. */
export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-block text-sm font-semibold text-primary underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  );
}

// Schola's messages: a card with a primary edge. A person's: an ornament wash.
const CHAT_TONE = {
  schola: "border-l-[3px] border-l-primary bg-card",
  person: "border-ornament/30 bg-ornament-soft",
} as const;

/** One message of a saved conversation: who wrote it, when, and the text. */
export function ChatMessage({
  author,
  tone,
  meta,
  children,
}: {
  author: string;
  tone: keyof typeof CHAT_TONE;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={cn("motion-rise rounded-lg border px-4 py-3 text-sm", CHAT_TONE[tone])}>
      <p className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold text-primary">{author}</span>
        {meta && <span className="text-xs text-muted-foreground">{meta}</span>}
      </p>
      <div className="whitespace-pre-line">{children}</div>
    </div>
  );
}
