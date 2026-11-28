"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { ENTER_KEY } from "@/lib/depth";
import { Button } from "@/components/ui/button";
import { signInAction, type SignInState } from "@/lib/auth-actions";

// Messages for ?error=… on /sign-in (set by our pages or by Auth.js).
const URL_ERRORS: Record<string, string> = {
  session: "Your session has ended. Please sign in again.",
};

/** Reads ?error= from the URL; must sit inside a <Suspense> boundary. */
export function SignInFormWithUrlError() {
  const code = useSearchParams().get("error");
  const urlError = code
    ? (URL_ERRORS[code] ?? "Sign-in failed. Please try again.")
    : undefined;
  return <SignInForm urlError={urlError} />;
}

const fieldClass = "h-12 w-full rounded-lg border border-input bg-card px-4 text-base outline-none transition focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20 aria-invalid:border-destructive";

export function SignInForm({ urlError }: { urlError?: string }) {
  const [state, formAction, pending] = useActionState<SignInState, FormData>(
    signInAction,
    {}
  );
  const error = state.error ?? urlError;

  return (
    <form action={formAction} className="space-y-5" onSubmit={() => {
      try { localStorage.setItem(ENTER_KEY, String(Date.now())); } catch { /* Storage is optional. */ }
    }}>
      <div className="space-y-2">
        <label htmlFor="identifier" className="block text-sm font-semibold">
          Username
        </label>
        <input
          id="identifier"
          name="identifier"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={150}
          defaultValue={state.identifier}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "sign-in-error" : undefined}
          className={fieldClass}
        />
      </div>
      <div className="space-y-2">
        <label htmlFor="password" className="block text-sm font-semibold">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={254}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "sign-in-error" : undefined}
          className={fieldClass}
        />
      </div>

      {error && (
        <p
          id="sign-in-error"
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
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
