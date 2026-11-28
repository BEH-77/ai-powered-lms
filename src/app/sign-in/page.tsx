import type { Metadata } from "next";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in · Schola" };

// WF-01 · Sign in (FR-001, FR-002)
export default function SignInPage() {
  return (
    <>
      <h1 className="text-title">Welcome back</h1>
      <p className="mt-2 mb-8 text-muted-foreground">
        Use your AUI email and password to access your courses.
      </p>

      <SignInForm />

      <hr className="my-6" />
      <p className="text-sm text-muted-foreground">
        Access automatically follows your university role.
      </p>
    </>
  );
}
