import { ThemedPhoto } from "@/components/layout/campus-photo";
import { Crest, Logo, Ornament } from "@/components/layout/logo";
import { ThemeMenu } from "@/components/layout/theme-controls";

// WF-01 frame (design v3): one sheet on the snowy campus. On wide screens the
// sheet opens like a folio: the wordmark and the theme's campus photo (the
// lobby in an arch for Cedar Hall, the snowy quad as a postcard for Winter
// Quad) on the left leaf, the sign-in form on the right. The campus stays
// visible all around the sheet. Phones: the form leaf only.
export default function SignInLayout({ children }: LayoutProps<"/sign-in">) {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center px-3 pt-16 pb-8 sm:px-6">
      <div className="absolute top-3 right-3 sm:top-4 sm:right-4">
        <ThemeMenu />
      </div>

      <div className="motion-rise grid w-full max-w-[1040px] overflow-hidden rounded-2xl border glass-card shadow-raised lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
        <aside className="relative isolate hidden flex-col border-r bg-muted/45 px-10 py-10 lg:flex">
          <div aria-hidden className="absolute inset-0 -z-10 pattern" />
          <Logo size="lg" />
          <p className="mt-2 text-muted-foreground">AI-powered learning, built around your courses</p>

          <figure className="flex flex-1 flex-col items-center justify-center pt-8">
            <ThemedPhoto
              place="signIn"
              sizes="(min-width: 1024px) 400px, 0px"
              className="size-full"
              frame={(name, image) =>
                name === "lobby" ? (
                  <span className="block aspect-[365/547] h-[min(440px,54vh)] overflow-hidden rounded-t-full bg-sidebar-accent shadow-raised ring-1 ring-primary/40 ring-offset-[10px] ring-offset-transparent">
                    {image}
                  </span>
                ) : (
                  <span className="block aspect-[678/452] w-full max-w-[400px] rotate-[-1.5deg] rounded-md border bg-card p-2 shadow-raised">
                    <span className="block size-full overflow-hidden rounded-sm">{image}</span>
                  </span>
                )
              }
            />
            <figcaption className="eyebrow mt-6 text-muted-foreground">
              <span className="winter:hidden">The campus lobby, Ifrane</span>
              <span className="hidden winter:inline">The campus in winter, Ifrane</span>
            </figcaption>
          </figure>
        </aside>

        <section className="flex flex-col px-6 py-9 sm:px-12 sm:py-12">
          <div className="mb-8 lg:hidden">
            <Logo size="lg" />
            <p className="mt-1.5 text-sm text-muted-foreground">AI-powered learning, built around your courses</p>
          </div>
          <Crest className="mb-8 w-32 text-primary winter:text-foreground" />
          <div className="flex-1">{children}</div>
          <p className="mt-10 flex flex-wrap items-center gap-x-2 gap-y-1 border-t pt-4 text-sm text-muted-foreground">
            A single sign-in for students and instructors
            <Ornament className="size-2.5" />
            Private course access
          </p>
        </section>
      </div>
    </main>
  );
}
