import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Crest, Logo } from "@/components/layout/logo";
import { ThemeMenu } from "@/components/layout/theme-controls";

export default function SignInLayout({ children }: LayoutProps<"/sign-in">) {
  return <main className="flex min-h-dvh w-full flex-1 flex-col bg-background">
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8 sm:py-6">
      <Link href="/" aria-label="Schola home" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"><Logo /></Link>
      <ThemeMenu />
    </header>
    <div className="mx-auto grid w-full max-w-5xl flex-1 items-center px-4 pb-10 sm:px-8 lg:py-9">
      <div className="grid overflow-hidden rounded-2xl border bg-card shadow-raised lg:grid-cols-[1fr_1fr]">
        <section className="mx-auto w-full max-w-[29rem] px-5 py-8 sm:px-10 sm:py-12 lg:px-12 lg:py-16">
          <Link href="/" className="mb-8 inline-flex items-center gap-2 rounded-sm text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring">
            <ArrowLeft size={16} aria-hidden /> Schola home
          </Link>
          {children}
        </section>
        <aside className="workspace-banner relative hidden min-h-[33rem] overflow-hidden text-white lg:flex lg:flex-col lg:justify-end">
          <Image src="/images/campus/campus-snow.webp" fill loading="eager" unoptimized alt="" className="object-cover opacity-65" />
          <div className="relative m-7 rounded-xl bg-[#16372e] px-6 py-5">
            <Crest className="mb-4 w-20 text-white" />
            <p className="font-heading text-2xl font-semibold">Al Akhawayn University</p>
            <p className="mt-1 text-sm text-white/80">Ifrane, Morocco</p>
          </div>
        </aside>
      </div>
    </div>
  </main>;
}
