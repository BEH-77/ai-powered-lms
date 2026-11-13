// Signs a script in as a demo account: creates the same session cookie
// Auth.js would create, using AUTH_SECRET from the environment. The secret is
// never printed. Used by `npm run smoke` and `npm run load`.

import { encode } from "next-auth/jwt";
import type { PrismaClient } from "../src/generated/prisma/client";

export const COOKIE = "authjs.session-token";

export async function sessionCookie(db: PrismaClient, email: string): Promise<string> {
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const token = await encode({
    secret: process.env.AUTH_SECRET!,
    salt: COOKIE,
    token: { sub: user.id, id: user.id, role: user.role, name: user.name, email: user.email },
  });
  return `${COOKIE}=${token}`;
}
