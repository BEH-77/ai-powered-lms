import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const hash = (value: string) => createHash("sha256").update(value).digest();

export function matchesDemoPassword(
  username: string,
  password: string,
  config: { environment?: string; enabled?: string; secret?: string; accounts?: string },
) {
  const { environment, enabled, secret, accounts } = config;
  if (environment !== "development" || enabled !== "1" || !secret || secret.length < 20) return false;

  const authorized = accounts?.split(",").map((account) => account.trim()).includes(username);
  if (!authorized || [username, `${username}@aui.ma`].includes(secret.toLowerCase())) return false;
  return timingSafeEqual(hash(password), hash(secret));
}
