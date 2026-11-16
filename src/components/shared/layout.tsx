import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";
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
  // Lists reveal their items one after another.
  return (
    <Tag className={cn(STACK_GAP[gap], Tag !== "div" && "motion-stagger")}>{children}</Tag>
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
    <div className={cn("motion-stagger grid items-start gap-4", SPLIT_RATIO[ratio])}>{children}</div>
  );
}

const COLUMN_COUNT = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  /** A wide field with a narrow one beside it, e.g. a name and a number. */
  "wide-narrow": "grid-cols-[1fr_5.5rem]",
} as const;

/** Form fields or small blocks side by side. */
export function Columns({
  count = 2,
  children,
}: {
  count?: keyof typeof COLUMN_COUNT;
  children: ReactNode;
}) {
  return <div className={cn("grid items-start gap-4", COLUMN_COUNT[count])}>{children}</div>;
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

/** A filter row: its fields share the width and the button stays on their line. */
export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-end gap-3 [&>div]:min-w-0 [&>div]:flex-1">{children}</div>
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

// Design v3: a plain panel is a ruled section (a line above, no box), so
// cards no longer hold boxes inside boxes; a tinted one is a soft field.
const PANEL_TONE = {
  plain: "border-t pt-4 first:border-t-0 first:pt-0",
  tint: "rounded-lg bg-primary/5 px-4 py-3",
  dashed: "rounded-lg border border-dashed px-4 py-3",
} as const;

/** One question, one message, one item with details, inside a card. */
export function Panel({
  title,
  action,
  tone = "plain",
  children,
}: {
  title?: ReactNode;
  action?: ReactNode;
  tone?: keyof typeof PANEL_TONE;
  children: ReactNode;
}) {
  return (
    <div className={cn("text-sm", PANEL_TONE[tone])}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h4 className="font-semibold">{title}</h4>}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

const CALLOUT = {
  info: { box: "border-info-line bg-info-soft text-foreground [&>svg]:text-info-ink", icon: Info },
  ok: { box: "border-ok-line bg-ok-soft text-ok-ink", icon: CircleCheck },
  warning: { box: "border-warn-line bg-warn-soft text-warn-ink", icon: CircleAlert },
} as const;

/** A short message inside a page: something to know, to fix, or that is fine. */
export function Callout({
  tone = "info",
  children,
}: {
  tone?: keyof typeof CALLOUT;
  children: ReactNode;
}) {
  const Icon = CALLOUT[tone].icon;
  return (
    <div className={cn("flex items-start gap-2 rounded-lg border px-4 py-3 text-sm", CALLOUT[tone].box)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 space-y-1">{children}</div>
    </div>
  );
}

/** Label and value pairs, e.g. the details of a published assignment. */
export function DetailList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {items.map((item) => (
        <Fragment key={item.label}>
          <dt className="font-semibold text-muted-foreground">{item.label}</dt>
          <dd className="min-w-0">{item.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** Labelled counts with a line between them, e.g. how far the grading of an assignment is. */
export function CountList({ items }: { items: { label: string; count: number }[] }) {
  return (
    <dl className="divide-y text-sm">
      {items.map((item) => (
        <div key={item.label} className="flex items-center justify-between gap-3 py-3 first:pt-0">
          <dt className="font-semibold">{item.label}</dt>
          <dd className="num min-w-12 text-right font-heading text-xl text-foreground">
            {item.count}
          </dd>
        </div>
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

/** A name with its share, e.g. a rubric criterion and its weight. */
export function WeightRow({
  label,
  detail,
  weight,
}: {
  label: string;
  detail?: ReactNode;
  weight: number;
}) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="min-w-0">
        <span className="font-semibold">{label}</span>
        {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
      </span>
      <span className="num shrink-0 text-sm font-semibold text-primary">
        {weight}%
      </span>
    </div>
  );
}
