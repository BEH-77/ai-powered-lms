"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function TimedAnswerForm({ action, children }: { action: (form: FormData) => Promise<void>; children: ReactNode }) {
  const started = useRef<number | null>(null);
  const elapsed = useRef<HTMLInputElement>(null);
  const dirty = useRef(false);

  useEffect(() => {
    function confirmNavigation(event: MouseEvent) {
      if (!dirty.current || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const target = new URL(link.href);
      if (target.origin === location.origin && target.pathname === location.pathname && target.search === location.search) return;
      if (!window.confirm("Leave this page without saving your answer?")) {
        event.preventDefault();
        event.stopPropagation();
      } else {
        dirty.current = false;
      }
    }

    function confirmUnload(event: BeforeUnloadEvent) {
      if (!dirty.current) return;
      event.preventDefault();
      event.returnValue = "";
    }

    document.addEventListener("click", confirmNavigation, true);
    window.addEventListener("beforeunload", confirmUnload);
    return () => {
      document.removeEventListener("click", confirmNavigation, true);
      window.removeEventListener("beforeunload", confirmUnload);
    };
  }, []);

  return <form action={action} onFocus={() => { started.current ??= performance.now(); }}
    onChange={() => { dirty.current = true; }}
    onSubmit={() => {
      dirty.current = false;
      if (elapsed.current && started.current !== null) {
        elapsed.current.value = String(Math.max(0, Math.floor((performance.now() - started.current) / 1000)));
      }
    }}>
    <input ref={elapsed} type="hidden" name="seconds" />
    {children}
  </form>;
}
