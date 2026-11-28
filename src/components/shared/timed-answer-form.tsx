"use client";

import { useRef, type ReactNode } from "react";

export function TimedAnswerForm({ action, children }: { action: (form: FormData) => Promise<void>; children: ReactNode }) {
  const started = useRef<number | null>(null);
  const elapsed = useRef<HTMLInputElement>(null);
  return <form action={action} onFocus={() => { started.current ??= performance.now(); }} onSubmit={() => {
    if (elapsed.current && started.current !== null) {
      elapsed.current.value = String(Math.max(0, Math.floor((performance.now() - started.current) / 1000)));
    }
  }}>
    <input ref={elapsed} type="hidden" name="seconds" />
    {children}
  </form>;
}
