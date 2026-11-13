import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck } from "lucide-react";

export const metadata: Metadata = { title: "Check your email · Schola" };

// Shown after a sign-in link was created (Auth.js "verify request" page).
export default function CheckEmailPage() {
  return (
    <>
      <MailCheck className="mb-4 size-10 text-primary" aria-hidden />
      <h1 className="text-[2rem] leading-tight font-semibold">Check your email</h1>
      <p className="mt-2 text-muted-foreground">
        We sent a sign-in link to your university email. It expires in 15
        minutes and works once.
      </p>

      {process.env.NODE_ENV !== "production" && (
        <p className="mt-6 rounded-lg bg-primary/8 px-4 py-3 text-sm text-foreground">
          <strong>Development mode:</strong> no email is sent. Open the link
          printed in the terminal running <code className="font-mono">npm run dev</code>.
        </p>
      )}

      <hr className="my-6" />
      <Link
        href="/sign-in"
        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        Use a different email
      </Link>
    </>
  );
}
