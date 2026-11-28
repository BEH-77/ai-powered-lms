import type { NextAuthConfig } from "next-auth";

// Session settings shared by the proxy (src/proxy.ts) and the full Auth.js
// setup (src/auth.ts). Kept free of database imports so the proxy can read
// the session cookie without loading PostgreSQL.
export const authConfig = {
  pages: {
    signIn: "/sign-in",
    error: "/sign-in",
  },
  // The session is a signed, encrypted cookie holding the user's id and role.
  // Pages re-check the role against the database (src/lib/authz.ts).
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  providers: [],
  logger: {
    // Auth.js errors can contain the decrypted session payload. Log the
    // category for diagnostics without account claims or credentials.
    error(error) {
      const category = "type" in error && typeof error.type === "string" ? error.type : "Error";
      console.warn("[schola auth]", category);
    },
  },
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
