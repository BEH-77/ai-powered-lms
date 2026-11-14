import { ThemedPhoto } from "@/components/layout/campus-photo";
import { Crest, Logo, Ornament } from "@/components/layout/logo";
import { ThemeMenu } from "@/components/layout/theme-controls";

// WF-01 frame: no sidebar, logo and tagline top-left, centred card. The snowy
// campus is the page background (fixed, with its lighter snowfall); on wide
// screens the logo sits on a frosted panel with the theme's campus photo: the
// lobby in an arch (Cedar Hall) or the snowy quad as a postcard (Winter Quad).
export default function SignInLayout({ children }: LayoutProps<"/sign-in">) {
  return (
    <div className="flex flex-1 flex-col gap-4 p-3 sm:p-4 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="relative isolate flex flex-col overflow-hidden rounded-2xl border glass-shell px-6 py-6 text-sidebar-foreground shadow-card pattern sm:px-10 lg:px-12 lg:py-10">
        <header className="motion-rise">
          <Logo size="lg" on="sidebar" />
          <p className="mt-2 text-sidebar-muted">AI-powered learning, built around your courses</p>
        </header>

        <figure className="hidden flex-1 flex-col items-center justify-center pt-10 pb-2 lg:flex">
          <ThemedPhoto
            place="signIn"
            sizes="(min-width: 1024px) 420px, 0px"
            className="size-full"
            frame={(name, image) =>
              name === "lobby" ? (
                <span className="block aspect-[365/547] h-[min(480px,58vh)] overflow-hidden rounded-t-full bg-sidebar-accent shadow-raised ring-1 ring-sidebar-primary/50 ring-offset-[10px] ring-offset-transparent">
                  {image}
                </span>
              ) : (
                <span className="block aspect-[678/452] w-full max-w-[420px] rotate-[-1.5deg] rounded-md border border-sidebar-border bg-card p-2 shadow-raised">
                  <span className="block size-full overflow-hidden rounded-sm">{image}</span>
                </span>
              )
            }
          />
          <figcaption className="motion-fade mt-6 text-[11px] font-semibold tracking-[0.22em] text-sidebar-muted uppercase">
            <span className="winter:hidden">The campus lobby · Ifrane</span>
            <span className="hidden winter:inline">The campus in winter · Ifrane</span>
          </figcaption>
        </figure>
      </div>

      <main className="relative flex flex-1 flex-col items-center justify-center px-1 pt-16 pb-6 sm:px-8">
        <div className="absolute top-2 right-2">
          <ThemeMenu />
        </div>
        <div className="motion-rise w-full max-w-[520px] rounded-2xl border glass-card px-6 py-9 shadow-raised sm:px-12">
          <Crest className="mb-6 w-36 text-primary winter:text-foreground" />
          {children}
        </div>
        <p className="motion-fade mt-6 flex flex-wrap items-center justify-center gap-x-2 rounded-full border glass-shell px-4 py-1.5 text-center text-sm text-sidebar-muted">
          A single sign-in for students and instructors
          <Ornament className="size-2.5" />
          Private course access
        </p>
      </main>
    </div>
  );
}
