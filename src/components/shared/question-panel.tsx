import type { ReactNode } from "react";

export function QuestionPanel({ title, children }: { title: string; children: ReactNode }) {
  return <section id="current-question" aria-label={title} className="scroll-mt-24 space-y-4 pt-2">{children}</section>;
}
