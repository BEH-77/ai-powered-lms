const institutionalAddress = /^([a-z0-9][a-z0-9._+-]{0,149})@aui\.ma$/i;

export function institutionalUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return institutionalAddress.exec(value.trim())?.[1].toLowerCase() ?? null;
}
