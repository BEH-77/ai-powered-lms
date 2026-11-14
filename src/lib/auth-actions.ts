"use server";

import { isKnownEmail, signIn, signOut } from "@/auth";

export type SignInState = { error?: string; email?: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** WF-01 form: ask Auth.js for a sign-in link for a known university email. */
export async function requestSignInLink(
  _prev: SignInState,
  formData: FormData
): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (!EMAIL_PATTERN.test(email)) {
    return { email, error: "Enter your university email address." };
  }

  // Quick check so the form can answer right away. Auth.js checks again in
  // its signIn callback (src/auth.ts), which is the real gate.
  if (!(await isKnownEmail(email))) {
    return {
      email,
      error:
        "No Schola account uses this email. Check the spelling or contact your course administrator.",
    };
  }

  // Creates the link, prints it to the server console, then redirects to
  // /sign-in/check-email. (signIn throws a redirect, so nothing runs after it.)
  await signIn("email", { email, redirectTo: "/" });
  return {};
}

export async function signOutAction() {
  await signOut({ redirectTo: "/sign-in" });
}
