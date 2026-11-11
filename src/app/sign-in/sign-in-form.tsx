"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestSignInLink, type SignInState } from "@/lib/auth-actions";

// Messages for ?error=… on /sign-in (set by our pages or by Auth.js).
const URL_ERRORS: Record<string, string> = {
  "unknown-email":
    "No Schola account uses this email. Check the spelling or contact your course administrator.",
  AccessDenied:
    "No Schola account uses this email. Check the spelling or contact your course administrator.",
  session: "Your session has ended. Please sign in again.",
  Verification:
    "This sign-in link has expired or was already used. Request a new one below.",
};

/** Reads ?error= from the URL; must sit inside a <Suspense> boundary. */
export function SignInFormWithUrlError() {
  const code = useSearchParams().get("error");
  const urlError = code
    ? (URL_ERRORS[code] ?? "Sign-in failed. Please try again.")
    : undefined;
  return <SignInForm urlError={urlError} />;
}

export function SignInForm({ urlError }: { urlError?: string }) {
  const [state, formAction, pending] = useActionState<SignInState, FormData>(
    requestSignInLink,
    {}
  );
  const error = state.error ?? urlError;

  return (
    <form action={formAction} noValidate className="space-y-5">
      <div className="space-y-2">
        <label
          htmlFor="email"
          className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase"
        >
          University email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          defaultValue={state.email}
          placeholder="name@university.edu"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "email-error" : undefined}
          className="h-12 w-full rounded-lg border border-input bg-card px-4 text-base outline-none transition placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20 aria-invalid:border-destructive"
        />
      </div>

      {error && (
        <p
          id="email-error"
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      <Button
        type="submit"
        disabled={pending}
        className="h-12 w-full rounded-xl text-base font-semibold"
      >
        {pending ? "Sending link…" : "Continue with university account"}
      </Button>
    </form>
  );
}
