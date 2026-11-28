"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Form from "next/form";
import { LogOut, Menu, Search, X } from "lucide-react";
import { NAV, type NavItem } from "@/lib/navigation";
import { Crest, Logo } from "@/components/layout/logo";
import { ThemeMenu } from "@/components/layout/theme-controls";
import { signOutAction } from "@/lib/auth-actions";
import { ROLE_HOME, type Role } from "@/lib/roles";
import { cn } from "@/lib/utils";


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
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const closeTrigger = useRef<HTMLButtonElement>(null);
  const logoutTrigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const closeMenu = () => setMenuOpen(false);
  const dismiss = () => {
    restoreFocus.current = true;
    setMenuOpen(false);
  };
  useEffect(() => {
    if (!menuOpen) {
      if (restoreFocus.current) menuTrigger.current?.focus();
      restoreFocus.current = false;
      return;
    }
    closeTrigger.current?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
      }
      if (event.key === "Tab") {
        const start = event.shiftKey ? closeTrigger.current : logoutTrigger.current;
        const next = event.shiftKey ? logoutTrigger.current : closeTrigger.current;
        if (document.activeElement === start) {
          event.preventDefault();
          next?.focus();
        }
      }
    }
    const desktop = window.matchMedia("(min-width: 48rem)");
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) setMenuOpen(false);
    }
    window.addEventListener("keydown", handleKey);
    desktop.addEventListener("change", closeOnDesktop);
    return () => {
      window.removeEventListener("keydown", handleKey);
      desktop.removeEventListener("change", closeOnDesktop);
    };
  }, [menuOpen]);

  return (
    <div className="workspace flex min-h-dvh flex-1">
      {/* WCAG 2.4.1: keyboard users can jump past the menu to the page. */}
      <a
        href="#main"
        inert={menuOpen}
        className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      {menuOpen && (
        <div
          aria-hidden
          className="fixed inset-0 z-30 bg-foreground/30 md:hidden"
          onClick={dismiss}
        />
      )}

      <aside
        id="app-sidebar"
        role={menuOpen ? "dialog" : undefined}
        aria-modal={menuOpen || undefined}
        aria-label={menuOpen ? "Workspace menu" : undefined}
        className={cn(
          "workspace-sidebar fixed inset-y-0 left-0 z-40 flex w-[15rem] flex-col overflow-x-hidden overflow-y-auto border-r border-sidebar-border px-3 py-5 text-sidebar-foreground transition-transform duration-150 motion-reduce:transition-none md:sticky md:top-0 md:h-dvh md:w-56 md:translate-x-0",
          // Closed on a small screen, the menu is also hidden from the keyboard
          // and screen readers, not only moved off-screen (WCAG 2.4.3).
          menuOpen ? "translate-x-0" : "-translate-x-full max-md:invisible"
        )}
      >
        <div className="mb-7 flex items-start justify-between gap-2 border-b border-sidebar-border px-3 pb-5">
          <div>
            <Logo on="sidebar" />
            <p className="mt-1 text-xs font-semibold text-sidebar-primary">
              {role === "STUDENT" ? "Student workspace" : "Instructor workspace"}
            </p>
          </div>
          <button
            type="button"
            ref={closeTrigger}
            onClick={dismiss}
            className="grid size-10 shrink-0 place-items-center rounded-md text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground md:hidden"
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

        <Crest className="mx-3 mb-5 w-20 shrink-0 text-sidebar-muted [@media(max-height:740px)]:hidden" />
        <form action={signOutAction} className="relative border-t border-sidebar-border px-1 pt-3">
          <button
            type="submit"
            ref={logoutTrigger}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-muted transition-colors outline-none hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <LogOut className="size-4" aria-hidden />
            Log out
          </button>
        </form>
      </aside>

      <div inert={menuOpen} className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b bg-card px-3 text-foreground sm:gap-3 sm:px-5 md:px-7">
          <button
            type="button"
            ref={menuTrigger}
            onClick={() => setMenuOpen(true)}
            className="grid size-10 shrink-0 place-items-center rounded-md text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring md:hidden"
            aria-label="Open menu"
            aria-controls="app-sidebar"
            aria-expanded={menuOpen}
          >
            <Menu className="size-5" />
          </button>
          <Link href={`${ROLE_HOME[role]}/search`} aria-label="Search Schola" className="grid size-10 shrink-0 place-items-center rounded-md outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring sm:hidden">
            <Search className="size-5" aria-hidden />
          </Link>
          <Form action={`${ROLE_HOME[role]}/search`} role="search" aria-label="Site search" className="hidden min-w-0 flex-1 items-center rounded-lg border bg-background px-1 focus-within:ring-2 focus-within:ring-ring sm:flex md:max-w-sm">
            <button type="submit" aria-label="Search Schola" className="rounded-md p-2 hover:bg-muted">
              <Search className="size-4" aria-hidden />
            </button>
            <input
              type="search"
              name="q"
              maxLength={120}
              placeholder="Search Schola…"
              aria-label="Search everything"
              className="min-w-0 flex-1 bg-transparent py-2 pr-2 text-sm outline-none placeholder:text-muted-foreground"
            />
          </Form>
          <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-4">
            <ThemeMenu />
            {userSlot}
          </div>
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1280px] flex-1 px-3 py-5 outline-none sm:px-5 sm:py-6 lg:px-8 lg:py-8"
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
  const base = "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150";

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        base,
        "outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
        active
          ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
          : "text-sidebar-muted hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
      )}
    >
      <Icon className={cn("size-4", active && "text-sidebar-primary")} aria-hidden />
      {item.label}
    </Link>
  );
}
