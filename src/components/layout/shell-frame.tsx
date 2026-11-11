"use client";

import { useState, type ReactNode } from "react";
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
import { Logo } from "@/components/layout/logo";
import { signOutAction } from "@/lib/auth-actions";
import type { Role } from "@/lib/roles";
import { cn } from "@/lib/utils";

type NavItem = { label: string; icon: LucideIcon; href?: string };

// Menus from the wireframes (WF-02 student, WF-08 instructor). Items without
// an href are built in later phases and show as "Soon" until then.
const NAV: Record<Role, NavItem[]> = {
  STUDENT: [
    { label: "Dashboard", icon: LayoutDashboard, href: "/student" },
    { label: "My Courses", icon: BookOpen },
    { label: "Assignments", icon: ClipboardList },
    { label: "Practice", icon: Target },
    { label: "Progress", icon: TrendingUp },
    { label: "Settings", icon: Settings },
  ],
  INSTRUCTOR: [
    { label: "Dashboard", icon: LayoutDashboard, href: "/instructor" },
    { label: "My Courses", icon: BookOpen },
    { label: "Assignments", icon: ClipboardList },
    { label: "Grade review", icon: ClipboardCheck },
    { label: "Class insights", icon: BarChart3 },
    { label: "Students", icon: Users },
    { label: "Settings", icon: Settings },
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
  const pathname = usePathname();
  // The mobile menu remembers the page it was opened on, so it closes by
  // itself after navigating to another page.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const menuOpen = openedOn === pathname;
  const setMenuOpen = (open: boolean) => setOpenedOn(open ? pathname : null);

  return (
    <div className="flex min-h-dvh flex-1">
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
          "fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r bg-card px-3 py-6 transition-transform md:sticky md:top-0 md:h-dvh md:w-56 md:translate-x-0",
          menuOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="mb-9 flex items-start justify-between px-3">
          <div>
            <Logo />
            <p className="mt-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              University LMS
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted md:hidden"
            aria-label="Close menu"
          >
            <X className="size-5" />
          </button>
        </div>

        <nav aria-label="Main" className="flex-1">
          <ul className="space-y-1">
            {NAV[role].map((item) => (
              <li key={item.label}>
                <NavLink item={item} active={item.href === pathname} />
              </li>
            ))}
          </ul>
        </nav>

        <form action={signOutAction} className="px-1">
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <LogOut className="size-4" aria-hidden />
            Log out
          </button>
        </form>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[72px] items-center gap-3 border-b bg-card px-4 md:px-8">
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
          <div className="ml-auto shrink-0">{userSlot}</div>
        </header>

        <main className="flex-1 px-4 py-8 md:px-9">
          {notice}
          {children}
        </main>
      </div>
    </div>
  );
}

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  const base =
    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] transition";

  if (!item.href) {
    return (
      <span
        aria-disabled="true"
        className={cn(base, "cursor-not-allowed text-muted-foreground/70")}
      >
        <Icon className="size-4" aria-hidden />
        {item.label}
        <span className="ml-auto rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase">
          Soon
        </span>
      </span>
    );
  }

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        base,
        active
          ? "bg-primary/10 font-semibold text-primary"
          : "text-foreground hover:bg-muted"
      )}
    >
      <Icon className="size-4" aria-hidden />
      {item.label}
    </Link>
  );
}
