import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, BarChart3, BookOpen, ClipboardCheck, FileText, Lightbulb, ListChecks } from "lucide-react";
import { Crest, Logo } from "@/components/layout/logo";
import { ThemeMenu } from "@/components/layout/theme-controls";
import { LinkButton } from "@/components/shared/ui";

const studentFeatures = [
  { icon: BookOpen, title: "Find your course materials", detail: "Open readings, videos and links in the modules your instructor organizes." },
  { icon: ListChecks, title: "Work through assignments", detail: "Save each answer as you go and see which questions are ready to hand in." },
  { icon: Lightbulb, title: "Learn from your attempts", detail: "Reveal instructor-approved hints, retry questions and check your progress." },
];

const instructorFeatures = [
  { icon: FileText, title: "Build reusable assignments", detail: "Organize modules and create multiple-choice, short-answer and essay questions." },
  { icon: ClipboardCheck, title: "Review and release grades", detail: "Review submitted work and suggested scores, then set the final grade." },
  { icon: BarChart3, title: "See where to focus", detail: "Compare dated performance snapshots and see which questions prompt the most hints." },
];

export function LandingPage() {
  return <div className="flex min-h-dvh flex-1 flex-col bg-background">
    <a href="#content" className="sr-only z-50 rounded-lg bg-card px-4 py-2 font-semibold text-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
    <header className="border-b bg-card">
      <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-4 sm:px-8">
        <Link href="/" aria-label="Schola home" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"><Logo /></Link>
        <div className="hidden items-center gap-6 px-2 text-sm font-semibold text-muted-foreground md:flex">
          <a href="#students" className="hover:text-primary">For students</a>
          <a href="#instructors" className="hover:text-primary">For instructors</a>
        </div>
        <div className="flex items-center gap-2 sm:gap-3"><ThemeMenu /><LinkButton href="/sign-in">Sign in</LinkButton></div>
      </nav>
    </header>
    <main id="content" className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-8">
      <section className="grid items-center gap-8 py-10 sm:gap-10 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <p className="mb-3 text-sm font-semibold text-primary">Al Akhawayn University</p>
          <h1 className="text-display text-foreground">Make progress in your courses</h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-muted-foreground sm:mt-5 sm:text-lg">
            Study with your instructor’s resources, hand in assignments and use progressive hints to understand where you got stuck.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <LinkButton href="/sign-in">Sign in with AUI <ArrowRight size={16} aria-hidden /></LinkButton>
            <LinkButton href="#students" variant="outline">Explore Schola <ArrowDown size={16} aria-hidden /></LinkButton>
          </div>
        </div>
        <figure className="overflow-hidden rounded-2xl border bg-card shadow-raised">
          <div className="relative aspect-[16/10]">
            <Image src="/images/campus/campus-snow.webp" alt="Snowy Al Akhawayn University campus in Ifrane" fill loading="eager" unoptimized className="object-cover" />
          </div>
          <figcaption className="flex items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-muted-foreground">
            <span>Al Akhawayn University campus</span><span>Ifrane</span>
          </figcaption>
        </figure>
      </section>
      <FeatureSection id="students" title="For students" features={studentFeatures} />
      <FeatureSection id="instructors" title="For instructors" features={instructorFeatures} />
    </main>
    <footer className="mt-5 border-t bg-card px-4 py-6 sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <Crest className="w-16 text-primary" />
        <span>Schola · Al Akhawayn University</span>
      </div>
    </footer>
  </div>;
}

function FeatureSection({ id, title, features }: { id: string; title: string; features: typeof studentFeatures }) {
  return <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 border-t py-8 sm:py-10">
    <h2 id={`${id}-title`} className="text-title mb-4">{title}</h2>
    <ul className="grid gap-3 sm:grid-cols-3">
      {features.map(({ icon: Icon, title, detail }) => <li key={title} className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
        <span className="mb-3 inline-grid size-9 place-items-center rounded-lg bg-primary/10 text-primary"><Icon size={18} aria-hidden /></span>
        <h3 className="text-section mb-1">{title}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{detail}</p>
      </li>)}
    </ul>
  </section>;
}
