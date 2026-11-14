import { Logo } from "@/components/layout/logo";

// WF-01 frame: no sidebar, logo and tagline top-left, centred card.
export default function SignInLayout({ children }: LayoutProps<"/sign-in">) {
  return (
    <div className="flex flex-1 flex-col px-4 py-8 sm:px-10 md:px-16">
      <header>
        <Logo size="lg" />
        <p className="mt-2 text-muted-foreground">
          AI-powered learning, built around your courses
        </p>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center py-10">
        <div className="w-full max-w-[540px] rounded-2xl border bg-card px-6 py-10 shadow-sm sm:px-14">
          {children}
        </div>
        <p className="mt-8 text-center text-sm text-muted-foreground">
          A single sign-in for students and instructors
          <span aria-hidden className="mx-2">
            •
          </span>
          Private course access
        </p>
      </main>
    </div>
  );
}
