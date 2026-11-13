import { ThemedPhoto } from "@/components/layout/campus-photo";
import { Crest, Logo, Ornament } from "@/components/layout/logo";
import { ThemeMenu } from "@/components/layout/theme-controls";
import { TitleEcho } from "@/components/shared/ui";

// WF-01 frame: no sidebar, logo and tagline top-left, centred card. On wide
// screens the logo sits on the brand panel with the theme's campus photo:
// the lobby in an arch (Cedar Hall) or the snowy quad as a postcard (Winter Quad).
export default function SignInLayout({ children }: LayoutProps<"/sign-in">) {
  return (
    <div
      data-backdrop="vivid"
      className="flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <div className="relative isolate flex flex-col overflow-hidden border-sidebar-border bg-sidebar px-6 py-7 text-sidebar-foreground pattern sm:px-10 lg:min-h-dvh lg:border-r lg:px-14 lg:py-12">
        <TitleEcho text="Schola" />
        <header className="motion-rise">
          <Logo size="lg" on="sidebar" />
          <p className="mt-2 text-sidebar-muted">AI-powered learning, built around your courses</p>
        </header>

        <figure className="hidden flex-1 flex-col items-center justify-center pt-10 pb-4 lg:flex">
          <ThemedPhoto
            place="signIn"
            sizes="(min-width: 1024px) 420px, 0px"
            className="size-full object-cover"
            frame={(name, image) =>
              name === "lobby" ? (
                <span className="block aspect-[365/547] h-[min(510px,62vh)] overflow-hidden rounded-t-full bg-sidebar-accent shadow-raised ring-1 ring-sidebar-primary/60 ring-offset-[10px] ring-offset-sidebar">
                  {image}
                </span>
              ) : (
                <span className="block aspect-[678/452] w-full max-w-[420px] rotate-[-1.5deg] rounded-md border border-sidebar-border bg-card p-2 shadow-raised">
                  <span className="block size-full overflow-hidden rounded-sm">{image}</span>
                </span>
              )
            }
          />
          <figcaption className="motion-fade motion-delay-2 mt-7 text-[11px] font-semibold tracking-[0.22em] text-sidebar-muted uppercase">
            <span className="winter:hidden">The campus lobby · Ifrane</span>
            <span className="hidden winter:inline">The campus in winter · Ifrane</span>
          </figcaption>
        </figure>
      </div>

      <main className="relative flex flex-1 flex-col items-center justify-center px-4 pt-20 pb-10 sm:px-10">
        <div className="absolute top-5 right-5">
          <ThemeMenu />
        </div>
        <div className="motion-rise motion-delay-1 w-full max-w-[520px] rounded-2xl border bg-card px-6 py-10 shadow-raised sm:px-12">
          <Crest className="mb-7 w-40 text-primary winter:text-foreground" />
          {children}
        </div>
        <p className="motion-fade motion-delay-2 mt-8 flex flex-wrap items-center justify-center gap-x-2 text-center text-sm text-muted-foreground">
          A single sign-in for students and instructors
          <Ornament className="size-2.5" />
          Private course access
        </p>
      </main>
    </div>
  );
}
