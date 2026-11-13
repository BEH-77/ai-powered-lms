"use client";

import { useActionState } from "react";
import { HELP_PROMPTS, MAX_HELP_MESSAGE, type HelpState } from "@/lib/ai/guidance";

/**
 * "Ask Schola" panel (WF-06): one-click prompts and a free question. The
 * reply is guidance only; a request for the answer is refused (FR-024).
 */
export function AskSchola({
  action,
  fields,
  prompts = HELP_PROMPTS,
}: {
  action: (previous: HelpState, formData: FormData) => Promise<HelpState>;
  /** Hidden fields that tell the server what the student is working on. */
  fields: Record<string, string>;
  prompts?: readonly string[];
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const hidden = Object.entries(fields).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
  // Two forms on purpose: pressing Enter in the text field must send the
  // typed question, not the first suggested prompt.
  return (
    <div>
      <form action={formAction} className="space-y-2.5">
        {hidden}
        {prompts.map((prompt) => (
          <button
            key={prompt}
            type="submit"
            name="prompt"
            value={prompt}
            disabled={pending}
            className="block w-full rounded-lg border border-primary/15 bg-primary/5 px-3.5 py-2.5 text-left text-sm transition outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-primary/30 disabled:opacity-60"
          >
            {prompt}
          </button>
        ))}
      </form>
      <form action={formAction} className="mt-2.5">
        {hidden}
        <div className="flex gap-2">
          <input
            name="message"
            required
            aria-label="Ask Schola for guidance"
            placeholder="Ask for guidance…"
            maxLength={MAX_HELP_MESSAGE}
            autoComplete="off"
            className="min-w-0 flex-1 rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none transition placeholder:text-muted-foreground/80 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20"
          />
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg border border-border bg-card px-3 text-sm font-semibold text-primary transition outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-primary/30 disabled:opacity-60"
          >
            Ask
          </button>
        </div>
      </form>

      <div aria-live="polite" className="mt-3 text-sm">
        {pending && <p className="text-muted-foreground">Schola is thinking…</p>}
        {!pending && state && "error" in state && (
          <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-danger-ink">
            {state.error}
          </p>
        )}
        {!pending && state && "reply" in state && (
          <div className="rounded-lg border bg-muted/50 px-3.5 py-3">
            <p className="text-xs text-muted-foreground">You asked: {state.asked}</p>
            {state.refused && (
              <p className="mt-1.5 text-xs font-semibold tracking-wide text-warn-ink uppercase">
                Guidance only
              </p>
            )}
            <p className="mt-1.5">{state.reply}</p>
          </div>
        )}
      </div>
    </div>
  );
}
