"use client";

import { Bot, Send, UserRound } from "lucide-react";
import { useActionState, useEffect, useId, useRef } from "react";
import { MAX_TUTOR_MESSAGE } from "@/lib/ai/tutor";
import { cn } from "@/lib/utils";

export type AskAiMessage = { id: string; role: "STUDENT" | "TUTOR"; content: string };

export type AskAiState = {
  messages: AskAiMessage[];
  error?: string;
  refused?: boolean;
};

/**
 * "Ask AI" tutor panel: the student's conversation, a box to ask, and the
 * rules in plain words. Errors (limits, timeouts, provider down) appear as a
 * message and the panel stays usable. Sits inside a frosted Card.
 */
export function AskAi({
  action,
  fields,
  initial,
  graded,
  questions,
  live,
}: {
  action: (previous: AskAiState, formData: FormData) => Promise<AskAiState>;
  /** Hidden fields that tell the server what the student is working on. */
  fields: Record<string, string>;
  initial: AskAiMessage[];
  /** On an assignment: tutor rules, visible to the instructor. */
  graded: boolean;
  /** Assignment questions to choose from (the tutor sees the chosen one). */
  questions?: { id: string; label: string }[];
  /** True when replies come from the real model (Groq), false for the simulation. */
  live: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, { messages: initial });
  const list = useRef<HTMLOListElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const noticeId = useId();
  const count = state.messages.length;

  // Newest message in view; the text box is emptied after a reply arrives.
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
    if (!state.error && box.current) box.current.value = "";
  }, [count, state.error]);

  return (
    <div className="space-y-3">
      <p id={noticeId} className="rounded-lg border border-info-line bg-info-soft px-3 py-2 text-xs text-info-ink">
        {graded
          ? "Ask AI explains, hints and asks guiding questions. It never gives the answer or writes your response. Your instructor can read this conversation."
          : "Ask AI helps you learn: try first, then ask. This conversation is saved with your practice session."}
        {!live && " (Simulated AI)"}
      </p>

      {count > 0 ? (
        <ol
          ref={list}
          aria-label="Conversation with Ask AI"
          className="max-h-80 space-y-2.5 overflow-y-auto overscroll-contain pr-1"
        >
          {state.messages.map((message) => {
            const mine = message.role === "STUDENT";
            const Icon = mine ? UserRound : Bot;
            return (
              <li key={message.id} className={cn("motion-rise flex gap-2", mine && "flex-row-reverse")}>
                <span
                  aria-hidden
                  className={cn(
                    "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full",
                    mine ? "bg-primary/10 text-primary" : "bg-ornament-soft text-ornament-ink"
                  )}
                >
                  <Icon className="size-3.5" />
                </span>
                <div
                  className={cn(
                    "max-w-[85%] rounded-xl border px-3 py-2 text-sm whitespace-pre-wrap",
                    mine ? "border-primary/20 bg-primary/5" : "bg-card"
                  )}
                >
                  <span className="sr-only">{mine ? "You: " : "Ask AI: "}</span>
                  {message.content}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">
          {graded ? "Ask about a concept, or where to start on a question." : "Ask about this question or its concept."}
        </p>
      )}

      <div aria-live="polite" className="text-sm">
        {pending && <p className="text-muted-foreground">Ask AI is thinking…</p>}
        {!pending && state.error && (
          <p role="alert" className="rounded-lg border border-warn-line bg-warn-soft px-3 py-2 text-warn-ink">
            {state.error}
          </p>
        )}
      </div>

      <form ref={formRef} action={formAction} className="space-y-2">
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {questions && questions.length > 0 && (
          <label className="block text-xs font-semibold text-muted-foreground">
            About
            <select
              name="aboutQuestionId"
              defaultValue={questions[0].id}
              className="mt-1 block w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20"
            >
              {questions.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={box}
            name="message"
            required
            rows={2}
            maxLength={MAX_TUTOR_MESSAGE}
            aria-label="Your question for Ask AI"
            aria-describedby={noticeId}
            placeholder={graded ? "Which concept applies here?" : "Why is my answer wrong?"}
            onKeyDown={(event) => {
              // Enter sends, Shift+Enter makes a new line.
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (!pending) formRef.current?.requestSubmit();
              }
            }}
            className="min-h-11 min-w-0 flex-1 resize-y rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none transition placeholder:text-muted-foreground/80 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20"
          />
          <button
            type="submit"
            disabled={pending}
            aria-label="Send"
            className="motion-lift grid size-11 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground shadow-card outline-none focus-visible:ring-3 focus-visible:ring-primary/30 disabled:opacity-60"
          >
            <Send aria-hidden className="size-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
