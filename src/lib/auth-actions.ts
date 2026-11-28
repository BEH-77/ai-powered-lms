"use server";

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";

export type SignInState = { error?: string; identifier?: string };

export async function signInAction(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const identifier = String(formData.get("identifier") ?? "").trim().slice(0, 150);
  try {
    await signIn("credentials", { identifier, password: formData.get("password"), redirectTo: "/" });
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    return {
      identifier,
      error: error.type === "CredentialsSignin"
        ? "Sign-in failed. Check your username and password, or try again shortly."
        : "Sign-in is temporarily unavailable. Try again shortly.",
    };
  }
  return {};
}

export async function signOutAction() {
  await signOut({ redirectTo: "/sign-in" });
}
