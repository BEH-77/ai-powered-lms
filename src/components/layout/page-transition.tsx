import { ViewTransition, type ReactNode } from "react";

/**
 * Animates changing page (design v3): rendered by the route templates, which
 * remount on every navigation, so the old page exits and the new one enters.
 * The animation itself is CSS (globals.css: page-exit / page-enter; reduced
 * motion: a short fade). default="none": form posts and refreshes on the same
 * page never animate. Browsers without View Transitions show the new page at once.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page-enter" exit="page-exit" default="none">
      {children}
    </ViewTransition>
  );
}
