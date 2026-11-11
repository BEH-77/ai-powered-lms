import type { NextAuthConfig } from "next-auth";

// Session settings shared by the proxy (src/proxy.ts) and the full Auth.js
// setup (src/auth.ts). Kept free of database imports so the proxy can read
// the session cookie without loading Prisma.
export const authConfig = {
  pages: {
    signIn: "/sign-in",
    verifyRequest: "/sign-in/check-email",
    error: "/sign-in",
  },
  // The session is a signed, encrypted cookie holding the user's id and role.
  // Pages re-check the role against the database (src/lib/authz.ts).
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      // `user` is only present right after sign-in; it is the database row.
      if (user) {
        token.id = user.id;
        token.role = user.role;
      }
      return token;
    },
    session({ session, token }) {
      if (token.id && token.role) {
        session.user.id = token.id;
        session.user.role = token.role;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
