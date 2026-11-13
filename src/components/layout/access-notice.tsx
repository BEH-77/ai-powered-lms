"use client";

import { ShieldAlert } from "lucide-react";
import { useSearchParams } from "next/navigation";

/** Shown when the proxy redirected someone away from the other role's pages. */
export function AccessNotice() {
  if (useSearchParams().get("denied") !== "1") return null;
  return (
    <p
      role="alert"
      className="mb-6 flex items-start gap-2 rounded-lg border border-warn-line bg-warn-soft px-4 py-3 text-sm text-warn-ink"
    >
      <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      You don&apos;t have access to that page, so you were brought back to your
      dashboard.
    </p>
  );
}
