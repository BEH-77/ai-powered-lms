"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** Answer textarea with a live word count against a limit (WF-04). */
export function AnswerBox({
  name,
  label,
  placeholder,
  maxWords,
  note,
  rows = 9,
  mono = false,
  defaultValue = "",
  required = true,
}: {
  name: string;
  label: string;
  placeholder: string;
  maxWords: number;
  note?: string;
  rows?: number;
  mono?: boolean;
  defaultValue?: string;
  /** False where an answer may be left empty, e.g. one question of several. */
  required?: boolean;
}) {
  const [text, setText] = useState(defaultValue);
  const count = text.trim() === "" ? 0 : text.trim().split(/\s+/).length;
  const over = count > maxWords;
  return (
    <div>
      <textarea
        name={name}
        aria-label={label}
        aria-describedby={`${name}-count`}
        aria-invalid={over || undefined}
        rows={rows}
        required={required}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        className={cn(
          "w-full rounded-lg border border-input bg-card px-3.5 py-3 text-sm outline-none transition placeholder:text-muted-foreground/80 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20 aria-invalid:border-destructive",
          mono && "font-mono"
        )}
      />
      <p id={`${name}-count`} className="mt-1.5 text-xs text-muted-foreground">
        <span className={cn(over && "font-semibold text-danger-ink")} aria-live="polite">
          {count} / {maxWords} words
        </span>
        {note && (
          <>
            <span aria-hidden className="mx-2">
              •
            </span>
            {note}
          </>
        )}
      </p>
    </div>
  );
}
