import type { LucideIcon } from "lucide-react";
import {
  ArrowDown,
  ArrowRight,
  BookOpenCheck,
  ChartColumnBig,
  ClipboardCheck,
  FileSearch,
  Lightbulb,
  ListChecks,
  LockKeyhole,
  MessageSquareQuote,
  Route,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from "lucide-react";
import type { ReactNode } from "react";
import { Crest, Logo, Ornament } from "@/components/layout/logo";
import { ThemeMenu } from "@/components/layout/theme-controls";
import { LinkButton, Meter, Pill, RatingBadge } from "@/components/shared/ui";

type Feature = { icon: LucideIcon; title: string; body: string };

const STUDENT_FEATURES: Feature[] = [
  {
    icon: ClipboardCheck,
    title: "Check what you really understand",
    body: "Explain a topic in your own words. Schola rates it Strong, Okay or Weak and names the slide to re-read.",
  },
  {
    icon: Lightbulb,
    title: "Practice that adapts, with hints",
    body: "Questions come from your professor's own material and get harder or easier with you. Hints guide; they never give the answer.",
  },
  {
    icon: Route,
    title: "A study plan with reasons",
    body: "What to practise first, and why: your weakest concepts, what your instructor stressed, and what is due soon.",
  },
  {
    icon: ChartColumnBig,
    title: "See your progress",
    body: "Mastery week by week, the concepts that left Weak, and a practice log you can export.",
  },
];

const INSTRUCTOR_FEATURES: Feature[] = [
  {
    icon: FileSearch,
    title: "Your materials become concepts",
    body: "Upload slides and readings; review the concepts Schola proposes, each linked to its page.",
  },
  {
    icon: ListChecks,
    title: "Questions you approve",
    body: "Generated questions, hints and explanations wait in a review queue. Students only see what you approve.",
  },
  {
    icon: UsersRound,
    title: "Where the class struggles",
    body: "Concepts most students are weak on, recurring mistakes with anonymous evidence, and what helped afterwards.",
  },
  {
    icon: MessageSquareQuote,
    title: "Grading drafts you decide on",
    body: "Agree the criteria in a short conversation; Schola drafts a correction with the evidence; you approve and release.",
  },
];

const RULES: Feature[] = [
  {
    icon: BookOpenCheck,
    title: "It never writes graded work",
    body: "On assignments, students get hints their instructor approved, and guidance only.",
  },
  {
    icon: ShieldCheck,
    title: "Grades are drafts until released",
    body: "Nothing an AI drafts reaches a student before an instructor approves and releases it.",
  },
  {
    icon: LockKeyhole,
    title: "Small groups stay private",
    body: "Class statistics are hidden for groups of fewer than five students.",
  },
  {
    icon: Sparkles,
    title: "Every answer cites its source",
    body: "Questions and feedback link to the file and the page or slide they come from.",
  },
];

/** The public landing page ("/" for visitors who are not signed in). */
export function LandingPage() {
  return (
    <div className="flex flex-1 flex-col overflow-x-clip">
      <a
        href="#content"
        className="sr-only z-50 rounded-lg bg-card px-4 py-2 font-semibold text-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 bg-linear-to-b from-background from-40% to-transparent p-3 sm:p-4">
        <nav
          aria-label="Main"
          className="mx-auto flex max-w-6xl items-center gap-2 rounded-2xl border glass-shell py-2 pr-2 pl-4 shadow-card sm:gap-4"
        >
          <a href="#top" aria-label="Schola, back to top" className="rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
            <Logo on="sidebar" />
          </a>
          <ul className="ml-auto hidden items-center gap-1 text-sm font-semibold text-sidebar-foreground md:flex">
            {[
              ["#students", "For students"],
              ["#instructors", "For instructors"],
              ["#rules", "Rules it keeps"],
            ].map(([href, label]) => (
              <li key={href}>
                <a
                  href={href}
                  className="rounded-lg px-3 py-2 transition-colors hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
          <div className="ml-auto flex items-center gap-2 md:ml-0">
            <ThemeMenu />
            <LinkButton href="/sign-in">Sign in</LinkButton>
          </div>
        </nav>
      </header>

      <main id="content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
      {/* The hero is transparent: its panel sits on the fixed campus background
          like every other panel. Room above it shows the campus. */}
      <section id="top" aria-labelledby="hero-title" className="scroll-mt-24">
        <div className="mx-auto w-full max-w-6xl px-3 pt-[30svh] pb-10 sm:px-4 sm:pt-[min(16rem,22svh)] sm:pb-16">
          <div className="motion-rise max-w-2xl rounded-3xl border glass-card px-6 py-7 shadow-raised sm:px-9 sm:py-9">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.22em] text-muted-foreground uppercase">
              <Ornament className="size-2.5" />
              Al Akhawayn University · Ifrane
            </p>
            <h1 id="hero-title" className="mt-4 text-[clamp(2.1rem,1.3rem+3vw,4.5rem)] text-primary winter:text-foreground">
              Practice built from your own courses
            </h1>
            <p className="mt-4 max-w-xl text-base text-muted-foreground sm:text-lg">
              Schola turns your professors&apos; slides and readings into practice that adapts to you, and shows
              instructors which concepts the class is struggling with, so the next lecture can fix them.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <LinkButton href="/sign-in" className="h-11 px-5 text-base">
                Sign in<span className="hidden sm:inline"> with your university account</span>
                <ArrowRight aria-hidden />
              </LinkButton>
              <LinkButton href="#students" variant="outline" className="h-11 px-5 text-base">
                See how it works
                <ArrowDown aria-hidden />
              </LinkButton>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-3 py-10 sm:gap-8 sm:px-4 sm:py-16">
        <FeatureSection
          id="students"
          eyebrow="For students"
          title="Know what to study next, and why"
          intro="Everything comes from your own courses, so practice matches what your professor will ask."
          features={STUDENT_FEATURES}
          preview={<StudentPreview />}
        />
        <FeatureSection
          id="instructors"
          eyebrow="For instructors"
          title="See the gaps before the exam does"
          intro="Schola does the drafting. You stay in charge of every question, insight and grade."
          features={INSTRUCTOR_FEATURES}
          preview={<InstructorPreview />}
        />
        <FeatureSection
          id="rules"
          eyebrow="Rules it keeps"
          title="Help with learning, never shortcuts"
          intro="The same rules apply in every course, for every student."
          features={RULES}
        />

        <section aria-labelledby="start-title" className="rounded-3xl border glass-card px-6 py-10 text-center shadow-card sm:px-12">
          <Crest className="mx-auto mb-6 w-32 text-primary winter:text-foreground" />
          <h2 id="start-title" className="text-3xl">
            Ready for this week&apos;s material?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
            One sign-in for students and instructors. Your access follows your university role.
          </p>
          <LinkButton href="/sign-in" className="mt-6 h-11 px-5 text-base">
            Sign in
            <ArrowRight aria-hidden />
          </LinkButton>
        </section>
      </div>
      </main>

      <footer className="mx-auto mb-6 flex w-[calc(100%-1.5rem)] max-w-6xl flex-wrap items-center justify-between gap-3 rounded-2xl border glass-shell px-5 py-4 text-sm text-sidebar-muted sm:w-[calc(100%-2rem)]">
        <Logo on="sidebar" />
        <p>CSC 3324 Software Engineering · Al Akhawayn University</p>
      </footer>
    </div>
  );
}

function FeatureSection({
  id,
  eyebrow,
  title,
  intro,
  features,
  preview,
}: {
  id: string;
  eyebrow: string;
  title: string;
  intro: string;
  features: Feature[];
  preview?: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-24 rounded-3xl border glass-card px-5 py-8 shadow-card sm:px-10 sm:py-10"
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start">
        <div>
          <p className="text-xs font-semibold tracking-[0.22em] text-ornament-ink uppercase">{eyebrow}</p>
          <h2 id={`${id}-title`} className="mt-2 text-3xl sm:text-4xl">
            {title}
          </h2>
          <p className="mt-3 text-muted-foreground">{intro}</p>
          {preview ? <div className="mt-6">{preview}</div> : null}
        </div>
        <ul className="motion-stagger grid gap-3 sm:grid-cols-2">
          {features.map(({ icon: Icon, title: name, body }) => (
            <li key={name} className="rounded-2xl border bg-card/70 p-5">
              <span className="mb-3 inline-grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                <Icon aria-hidden className="size-5" />
              </span>
              <h3 className="font-heading text-lg leading-snug">{name}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** A small, static picture of real screen parts: a check result and a mastery bar. */
function StudentPreview() {
  return (
    <figure className="rounded-2xl border bg-card p-5 shadow-card">
      <figcaption className="text-xs font-semibold tracking-[0.18em] text-muted-foreground uppercase">
        Example · understanding check
      </figcaption>
      <div className="mt-4 space-y-3 text-sm">
        {(
          [
            ["Security dilemma", 84],
            ["Balance of power", 66],
            ["Collective security", 41],
          ] as const
        ).map(([concept, value]) => (
          <div key={concept}>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <span className="font-medium">{concept}</span>
              <RatingBadge value={value} />
            </div>
            <Meter value={value} label={`Example: ${concept} mastery`} />
          </div>
        ))}
      </div>
      <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">
        Review: <span className="font-medium text-foreground">IR 1301 · Lecture 4, slide 12</span>
      </p>
    </figure>
  );
}

function InstructorPreview() {
  return (
    <figure className="rounded-2xl border bg-card p-5 shadow-card">
      <figcaption className="text-xs font-semibold tracking-[0.18em] text-muted-foreground uppercase">
        Example · class insight
      </figcaption>
      <p className="mt-3 font-heading text-lg leading-snug">Nested loops: counting steps as O(n)</p>
      <p className="mt-1 text-sm text-muted-foreground">6 of 8 students affected · CSC 2302 · Section A</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Pill tone="amber">Proposed</Pill>
        <Pill tone="neutral">3 anonymous excerpts</Pill>
      </div>
      <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">
        Accept it, add a note, or assign practice to the section.
      </p>
    </figure>
  );
}
