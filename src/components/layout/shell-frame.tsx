"use client";

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  Target,
  TrendingUp,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Crest, Logo } from "@/components/layout/logo";
import { ThemeMenu } from "@/components/layout/theme-controls";
import { signOutAction } from "@/lib/auth-actions";
import type { Role } from "@/lib/roles";
import { cn } from "@/lib/utils";

type NavItem = { label: string; icon: LucideIcon; href?: string };

// Menus from the wireframes (WF-02 student, WF-08 instructor). Items without
// an href are built in later phases and show as "Soon" until then.
const NAV: Record<Role, NavItem[]> = {
  STUDENT: [
    { label: "Dashboard", icon: LayoutDashboard, href: "/student" },
    { label: "My Courses", icon: BookOpen, href: "/student/courses" },
    { label: "Assignments", icon: ClipboardList, href: "/student/assignments" },
    { label: "Practice", icon: Target, href: "/student/practice" },
    { label: "Progress", icon: TrendingUp, href: "/student/progress" },
    { label: "Settings", icon: Settings, href: "/student/settings" },
  ],
  INSTRUCTOR: [
    { label: "Dashboard", icon: LayoutDashboard, href: "/instructor" },
    { label: "My Courses", icon: BookOpen, href: "/instructor/courses" },
    { label: "Assignments", icon: ClipboardList, href: "/instructor/assignments" },
    { label: "Grade review", icon: ClipboardCheck, href: "/instructor/grading" },
    { label: "Class insights", icon: BarChart3, href: "/instructor/insights" },
    { label: "Students", icon: Users, href: "/instructor/students" },
    { label: "Settings", icon: Settings, href: "/instructor/settings" },
  ],
};

/**
 * Signed-in page frame: sidebar + top bar + content. On small screens the
 * sidebar becomes a slide-in menu opened from the top bar.
 */
export function ShellFrame({
  role,
  userSlot,
  notice,
  children,
}: {
  role: Role;
  userSlot: ReactNode;
  notice?: ReactNode;
  children: ReactNode;
}) {
  // The mobile menu closes when one of its links is chosen.
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="flex min-h-dvh flex-1">
      {/* WCAG 2.4.1: keyboard users can jump past the menu to the page. */}
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      {menuOpen && (
        <div
          aria-hidden
          className="fixed inset-0 z-30 bg-foreground/30 md:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside
        id="app-sidebar"
        className={cn(
          // Frosted glass over the campus; opaque when it slides over the page on a phone.
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col overflow-x-hidden overflow-y-auto border-r glass-shell px-3 py-7 text-sidebar-foreground transition-transform duration-300 ease-(--ease-soft) max-md:bg-sidebar md:sticky md:top-0 md:h-dvh md:w-60 md:translate-x-0",
          // Closed on a small screen, the menu is also hidden from the keyboard
          // and screen readers, not only moved off-screen (WCAG 2.4.3).
          menuOpen ? "translate-x-0" : "-translate-x-full max-md:invisible"
        )}
      >
        {/* The theme's pattern (Cedar Hall: the carved-ceiling star lattice), fading in towards the bottom. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-72 pattern mask-t-from-0% mask-t-to-100%"
        />
        <div className="relative mb-10 flex items-start justify-between px-3">
          <div>
            <Logo on="sidebar" />
            <p className="mt-1.5 text-[10.5px] font-semibold tracking-[0.2em] text-sidebar-primary uppercase">
              University LMS
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            className="rounded-md p-1 text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground md:hidden"
            aria-label="Close menu"
          >
            <X className="size-5" />
          </button>
        </div>

        <nav aria-label="Main" className="relative flex-1">
          {/* The current path is only known per request (Next.js Cache
              Components), so the highlighted item streams in. */}
          <Suspense fallback={<NavList role={role} pathname={null} onNavigate={closeMenu} />}>
            <CurrentNavList role={role} onNavigate={closeMenu} />
          </Suspense>
        </nav>

        <Crest className="relative mx-3 mb-4 w-28 shrink-0 text-sidebar-muted opacity-80 [@media(max-height:680px)]:hidden" />
        <form action={signOutAction} className="relative border-t border-sidebar-border px-1 pt-3">
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-muted transition-colors outline-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <LogOut className="size-4" aria-hidden />
            Log out
          </button>
        </form>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[72px] items-center gap-3 border-b glass-shell px-4 text-sidebar-foreground md:px-9">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="rounded-md p-2 text-foreground hover:bg-muted md:hidden"
            aria-label="Open menu"
            aria-controls="app-sidebar"
            aria-expanded={menuOpen}
          >
            <Menu className="size-5" />
          </button>
          <div className="relative min-w-0 flex-1 md:max-w-md">
            <Search
              className="pointer-events-none absolute top-1/2 left-0 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              disabled
              placeholder="Search everything…"
              aria-label="Search (coming soon)"
              className="w-full bg-transparent py-2 pl-6 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
            />
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-3 sm:gap-4">
            <ThemeMenu />
            {userSlot}
          </div>
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-8 outline-none md:px-9 md:py-10"
        >
          {notice}
          {children}
        </main>
      </div>
    </div>
  );
}

function CurrentNavList({ role, onNavigate }: { role: Role; onNavigate: () => void }) {
  return <NavList role={role} pathname={usePathname()} onNavigate={onNavigate} />;
}

function NavList({
  role,
  pathname,
  onNavigate,
}: {
  role: Role;
  pathname: string | null;
  onNavigate: () => void;
}) {
  const items = NAV[role];
  const current = pathname === null ? -1 : items.findIndex((item) => isActive(item, pathname));
  return (
    <ul className="relative space-y-1">
      {/* The highlight glides to the selected item: every item is 2.75rem
          tall with 0.25rem between, so item n sits n × 3rem down. */}
      {current >= 0 && (
        <li
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-11 rounded-lg bg-sidebar-accent transition-transform duration-250 ease-(--ease-soft) before:absolute before:inset-y-2 before:-left-3 before:w-1 before:rounded-r-full before:bg-sidebar-primary motion-reduce:transition-none"
          style={{ transform: `translateY(${current * 3}rem)` }}
        />
      )}
      {items.map((item, index) => (
        <li key={item.label} className="relative">
          <NavLink item={item} active={index === current} onNavigate={onNavigate} />
        </li>
      ))}
    </ul>
  );
}

/** Dashboard matches only its own page; other items also match their sub-pages. */
function isActive(item: NavItem, pathname: string): boolean {
  if (!item.href) return false;
  if (item.href === pathname) return true;
  const isHome = item.href === "/student" || item.href === "/instructor";
  return !isHome && pathname.startsWith(`${item.href}/`);
}

function NavLink({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate: () => void;
}) {
  const Icon = item.icon;
  const base =
    "relative flex h-11 items-center gap-3 rounded-lg px-3 text-[15px] transition-colors duration-200";

  if (!item.href) {
    return (
      <span
        aria-disabled="true"
        className={cn(base, "cursor-not-allowed text-sidebar-muted/70")}
      >
        <Icon className="size-4" aria-hidden />
        {item.label}
        <span className="ml-auto rounded bg-sidebar-accent px-1.5 py-0.5 text-[10px] font-medium uppercase">
          Soon
        </span>
      </span>
    );
  }

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        base,
        "outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
        // Active: on the gliding highlight (see NavList).
        active
          ? "font-semibold text-sidebar-accent-foreground"
          : "text-sidebar-muted hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
      )}
    >
      <Icon className={cn("size-4", active && "text-sidebar-primary")} aria-hidden />
      {item.label}
    </Link>
  );
}
