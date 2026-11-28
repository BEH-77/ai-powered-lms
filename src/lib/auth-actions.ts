"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { ROLE_HOME } from "@/lib/roles";
import { findProfileByUsername } from "@/server/repositories/identity";
import { signIn, signOut } from "@/auth";

export type SignInState = { error?: string; identifier?: string };

export async function signInAction(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const identifier = String(formData.get("identifier") ?? "").trim().slice(0, 150);
  try {
    await signIn("credentials", { identifier, password: formData.get("password"), redirect: false });
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    return {
      identifier,
      error: error.type === "CredentialsSignin"
        ? "Sign-in failed. Check your username and password, or try again shortly."
        : "Sign-in is temporarily unavailable. Try again shortly.",
    };
  }
  // Auth.js has set the cookie. Route to the verified account's dashboard
  // directly so client navigation cannot land on a cached public home page.
  const profile = await findProfileByUsername(identifier);
  if (!profile?.active) redirect("/sign-in?error=session");
  redirect(ROLE_HOME[profile.role]);
}

export async function signOutAction() {
  await signOut({ redirectTo: "/sign-in" });
}
