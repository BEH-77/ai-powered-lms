import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm, SignInFormWithUrlError } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in · Schola" };

// WF-01 · Sign in (FR-001, FR-002)
export default function SignInPage() {
  return (
    <>
      <h1 className="text-[2rem] leading-tight font-semibold">Welcome back</h1>
      <p className="mt-2 mb-8 text-muted-foreground">
        Sign in with your university account to continue.
      </p>

      {/* The form reads ?error= from the URL, which happens per request. */}
      <Suspense fallback={<SignInForm />}>
        <SignInFormWithUrlError />
      </Suspense>

      <hr className="my-6" />
      <p className="text-sm text-muted-foreground">
        Access automatically follows your university role.
      </p>
    </>
  );
}
