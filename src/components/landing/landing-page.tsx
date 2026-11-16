import type { LucideIcon } from "lucide-react";
import { ArrowDown, ArrowRight, BookOpenCheck, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import { Crest, Logo } from "@/components/layout/logo";
import { ThemeMenu } from "@/components/layout/theme-controls";
import { LinkButton, Meter, Pill, RatingBadge } from "@/components/shared/ui";

type Feature = { title: string; body: string };
type Rule = Feature & { icon: LucideIcon };

const STUDENT_FEATURES: Feature[] = [
  {
    title: "Check what you really understand",
    body: "Explain a topic in your own words. Schola rates it Strong, Okay or Weak and names the slide to re-read.",
  },
  {
    title: "Practice that adapts, with hints",
    body: "Questions come from your professor's own material and get harder or easier with you. Hints guide; they never give the answer.",
  },
  {
    title: "A study plan with reasons",
    body: "What to practise first, and why: your weakest concepts, what your instructor stressed, and what is due soon.",
  },
  {
    title: "See your progress",
    body: "Mastery week by week, the concepts that left Weak, and a practice log you can export.",
  },
];

const INSTRUCTOR_FEATURES: Feature[] = [
  {
    title: "Your materials become concepts",
    body: "Upload slides and readings; review the concepts Schola proposes, each linked to its page.",
  },
  {
    title: "Questions you approve",
    body: "Generated questions, hints and explanations wait in a review queue. Students only see what you approve.",
  },
  {
    title: "Where the class struggles",
    body: "Concepts most students are weak on, recurring mistakes with anonymous evidence, and what helped afterwards.",
  },
  {
    title: "Grading drafts you decide on",
    body: "Agree the criteria in a short conversation; Schola drafts a correction with the evidence; you approve and release.",
  },
];

const RULES: Rule[] = [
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

const SHEET = "scroll-mt-24 reveal rounded-2xl border glass-card px-5 py-8 shadow-card sm:px-10 sm:py-12";

/**
 * The public landing page ("/" for visitors who are not signed in).
 * Design v3: the snowy campus is the one standout moment; each section has
 * its own layout (a numbered list, a ruled grid beside a large example, a
 * strip of rules), in the theme's serif, with no icon tiles.
 */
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
          className="mx-auto flex max-w-6xl items-center gap-2 rounded-xl border glass-shell py-2 pr-2 pl-4 shadow-card sm:gap-4"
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
        {/* The hero panel sits low on the fixed campus background, leaving the
            first screen to the campus itself. */}
        <section id="top" aria-labelledby="hero-title" className="scroll-mt-24">
          <div className="mx-auto w-full max-w-6xl px-3 pt-[34svh] pb-12 sm:px-4 sm:pt-[min(18rem,26svh)] sm:pb-20">
            <div className="motion-rise max-w-[44rem] rounded-2xl border glass-card px-6 py-8 shadow-raised sm:px-10 sm:py-10">
              <p className="eyebrow">Al Akhawayn University · Ifrane</p>
              <h1 id="hero-title" className="mt-3 text-display text-primary winter:text-foreground">
                Practice built from your own courses
              </h1>
              <p className="mt-5 max-w-xl text-base text-muted-foreground sm:text-lg">
                Schola turns your professors&apos; slides and readings into practice that adapts to you, and shows
                instructors which concepts the class is struggling with, so the next lecture can fix them.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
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

        <div className="mx-auto flex w-full max-w-6xl flex-col gap-block px-3 pb-12 sm:gap-section sm:px-4 sm:pb-20">
          {/* For students: heading and example on the left, a numbered list on the right. */}
          <section id="students" aria-labelledby="students-title" className={SHEET}>
            <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
              <div>
                <p className="eyebrow">For students</p>
                <h2 id="students-title" className="mt-2 text-[clamp(1.9rem,1.5rem+1.4vw,2.6rem)] leading-[1.08]">
                  Know what to study next, and why
                </h2>
                <p className="mt-4 text-muted-foreground">
                  Everything comes from your own courses, so practice matches what your professor will ask.
                </p>
                <div className="mt-8">
                  <StudentPreview />
                </div>
              </div>
              <ol className="motion-stagger self-center">
                {STUDENT_FEATURES.map(({ title, body }, index) => (
                  <li key={title} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-4 border-t py-5 first:border-t-0 first:pt-0 last:pb-0">
                    <span aria-hidden className="numeral text-[1.75rem] text-ornament-ink">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <h3 className="font-heading text-xl leading-snug">{title}</h3>
                      <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* For instructors: a wide heading with its intro beside it, then a
              ruled grid and a large example. */}
          <section id="instructors" aria-labelledby="instructors-title" className={SHEET}>
            <div className="grid gap-4 border-b pb-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-14">
              <div>
                <p className="eyebrow">For instructors</p>
                <h2 id="instructors-title" className="mt-2 text-[clamp(1.9rem,1.5rem+1.4vw,2.6rem)] leading-[1.08]">
                  See the gaps before the exam does
                </h2>
              </div>
              <p className="text-muted-foreground">
                Schola does the drafting. You stay in charge of every question, insight and grade.
              </p>
            </div>
            <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-14">
              <ul className="motion-stagger grid gap-x-8 gap-y-7 sm:grid-cols-2">
                {INSTRUCTOR_FEATURES.map(({ title, body }) => (
                  <li key={title} className="border-t-2 border-primary/70 pt-4">
                    <h3 className="font-heading text-lg leading-snug">{title}</h3>
                    <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
                  </li>
                ))}
              </ul>
              <InstructorPreview />
            </div>
          </section>

          {/* Rules it keeps: one strip, four columns divided by hairlines. */}
          <section id="rules" aria-labelledby="rules-title" className={SHEET}>
            <div className="max-w-2xl">
              <p className="eyebrow">Rules it keeps</p>
              <h2 id="rules-title" className="mt-2 text-[clamp(1.9rem,1.5rem+1.4vw,2.6rem)] leading-[1.08]">
                Help with learning, never shortcuts
              </h2>
              <p className="mt-4 text-muted-foreground">The same rules apply in every course, for every student.</p>
            </div>
            <ul className="motion-stagger mt-10 grid gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {RULES.map(({ icon: Icon, title, body }) => (
                <li key={title} className="border-t pt-5 sm:px-5 lg:border-t-0 lg:border-l lg:pt-0 lg:first:border-l-0 lg:first:pl-0">
                  <Icon aria-hidden className="size-5 text-ornament-ink" strokeWidth={1.6} />
                  <h3 className="mt-3 font-heading text-lg leading-snug">{title}</h3>
                  <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
                </li>
              ))}
            </ul>
          </section>

          <section
            aria-labelledby="start-title"
            className="reveal grid items-center gap-6 rounded-2xl border glass-card px-6 py-9 shadow-card sm:px-10 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-10"
          >
            <Crest className="w-28 text-primary winter:text-foreground" />
            <div>
              <h2 id="start-title" className="text-[clamp(1.6rem,1.35rem+0.9vw,2.1rem)] leading-tight">
                Ready for this week&apos;s material?
              </h2>
              <p className="mt-2 max-w-xl text-muted-foreground">
                One sign-in for students and instructors. Your access follows your university role.
              </p>
            </div>
            <LinkButton href="/sign-in" className="h-11 justify-self-start px-5 text-base">
              Sign in
              <ArrowRight aria-hidden />
            </LinkButton>
          </section>
        </div>
      </main>

      <footer className="mx-auto mb-6 flex w-[calc(100%-1.5rem)] max-w-6xl flex-wrap items-center justify-between gap-3 rounded-xl border glass-shell px-5 py-4 text-sm text-sidebar-muted sm:w-[calc(100%-2rem)]">
        <Logo on="sidebar" />
        <p>CSC 3324 Software Engineering · Al Akhawayn University</p>
      </footer>
    </div>
  );
}

/** A small, static picture of real screen parts: a check result and a mastery bar. */
function StudentPreview() {
  return (
    <figure className="rounded-xl border bg-card p-5 shadow-card">
      <figcaption className="eyebrow text-muted-foreground">Example · understanding check</figcaption>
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
    <figure className="self-start rounded-xl border bg-card p-6 shadow-card">
      <figcaption className="eyebrow text-muted-foreground">Example · class insight</figcaption>
      <p className="mt-3 font-heading text-xl leading-snug">Nested loops: counting steps as O(n)</p>
      <div className="mt-4 flex items-baseline gap-3">
        <span aria-hidden className="numeral text-primary">6/8</span>
        <p className="text-sm text-muted-foreground">6 of 8 students affected · CSC 2302 · Section A</p>
      </div>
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
