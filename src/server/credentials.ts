import { createHash, timingSafeEqual } from "node:crypto";
import { compare } from "bcryptjs";
import { findCredential } from "./repositories/identity";

// Bound CPU work and password attempts within this server process.
const attempts = new Map<string, { count: number; expires: number }>();
const windowMs = 60_000;
let globalLimit = { count: 0, expires: 0 };
let checking = 0;
const bcryptFormat = /^\$2[aby]\$(?:0[4-9]|1[0-4])\$[./A-Za-z0-9]{53}$/;
const dummyHash = "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

export async function authenticate(identifier: string, password: string) {
  if (!identifier || identifier.length > 150 || !password || password.length > 254) return null;
  const key = identifier.toLowerCase();
  const now = Date.now();
  if (globalLimit.expires <= now) {
    globalLimit = { count: 0, expires: now + windowMs };
    for (const [name, value] of attempts) if (value.expires <= now) attempts.delete(name);
  }
  const saved = attempts.get(key);
  const entry = saved && saved.expires > now ? saved : { count: 0, expires: now + windowMs };
  if (entry.count >= 8 || globalLimit.count >= 80 || checking >= 4) return null;
  entry.count++;
  globalLimit.count++;
  attempts.set(key, entry);
  checking++;
  try {
    const account = await findCredential(identifier);
    const usable = Boolean(account && bcryptFormat.test(account.password_hash) && Buffer.byteLength(password) <= 72);
    const matches = await compare(password, usable && account ? account.password_hash : dummyHash);
    const developmentLogin = account && matchesDemoPassword(
      account.email, password, process.env.NODE_ENV, process.env.SCHOLA_DEMO_LOGIN,
    );
    if (!account?.active || !((usable && matches) || developmentLogin)) return null;
    return { id: String(account.id), role: account.role, name: account.name, email: account.email };
  } finally {
    checking--;
  }
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export function matchesDemoPassword(email: string, password: string, environment: string | undefined, enabled: string | undefined) {
  const at = email.indexOf("@");
  return environment === "development" && enabled === "1" && at > 0
    && timingSafeEqual(digest(password), digest(email.slice(0, at)));
}
