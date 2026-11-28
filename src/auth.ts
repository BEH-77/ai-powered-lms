import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "@/auth.config";
import { authenticate } from "@/server/credentials";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { identifier: { label: "AUI Email", type: "email" }, password: { type: "password" } },
      async authorize({ identifier, password }) {
        if (typeof identifier !== "string" || typeof password !== "string") return null;
        return authenticate(identifier.trim(), password);
      },
    }),
  ],
});
