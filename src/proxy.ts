import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import { ROLE_HOME } from "@/lib/roles";

// Runs before every page request (Next.js 16 "proxy", formerly middleware).
//  - Signed out: only the landing page ("/") and the /sign-in pages are reachable.
//  - Signed in: students stay in /student/*, instructors in /instructor/*.
// This is the first lock; each layout checks the role again in the database.
const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { pathname, searchParams } = req.nextUrl;
  const role = req.auth?.user?.role;
  const onSignIn = pathname === "/sign-in" || pathname.startsWith("/sign-in/");

  if (!role) {
    if (onSignIn || pathname === "/") return NextResponse.next();
    return NextResponse.redirect(new URL("/sign-in", req.nextUrl));
  }

  const home = ROLE_HOME[role];

  // A signed-in user has no reason to see the sign-in pages, except when a
  // page sent them back because their session no longer matches the database.
  if (onSignIn) {
    if (searchParams.has("error")) return NextResponse.next();
    return NextResponse.redirect(new URL(home, req.nextUrl));
  }

  if (pathname === "/") {
    return NextResponse.redirect(new URL(home, req.nextUrl));
  }

  const area = ["/student", "/instructor"].find(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (area && area !== home) {
    const url = new URL(home, req.nextUrl);
    url.searchParams.set("denied", "1");
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
});

export const config = {
  // Everything except Auth.js endpoints, Next.js internals and static files.
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
