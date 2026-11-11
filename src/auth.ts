import NextAuth from "next-auth";
import type { EmailConfig } from "next-auth/providers/email";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { authConfig } from "@/auth.config";
import { db } from "@/lib/db";

// v1: the university email link is "sent" by printing it in the terminal
// running `npm run dev`. Replace sendVerificationRequest with a real mailer
// (or university SSO) before any deployment.
const universityEmail: EmailConfig = {
  id: "email",
  type: "email",
  name: "University email",
  maxAge: 15 * 60, // links expire after 15 minutes
  async sendVerificationRequest({ identifier, url, expires }) {
    console.log(
      [
        "",
        "──────────────── Schola sign-in link ────────────────",
        `To:      ${identifier}`,
        `Expires: ${expires.toLocaleTimeString()}`,
        url,
        "──────────────────────────────────────────────────────",
        "",
      ].join("\n")
    );
  },
};

/** Only people already in the User table may sign in (FR-001, FR-002). */
export async function isKnownEmail(email: string) {
  const user = await db.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true },
  });
  return user !== null;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(db),
  providers: [universityEmail],
  callbacks: {
    ...authConfig.callbacks,
    // Runs before a link is created and again when the link is opened.
    // Unknown emails never get a link, and Auth.js never creates accounts.
    async signIn({ user }) {
      if (!user.email || !(await isKnownEmail(user.email))) {
        return "/sign-in?error=unknown-email";
      }
      return true;
    },
  },
});
