export class FormError extends Error {}

export function validId(value: unknown): number | null {
  const number = typeof value === "number" ? value : /^-?\d+$/.test(String(value)) ? Number(value) : NaN;
  return Number.isInteger(number) && number >= -2147483648 && number <= 2147483647
    ? number
    : null;
}

export function id(value: unknown): number {
  const parsed = validId(value);
  if (parsed === null) throw new FormError("Choose a valid record.");
  return parsed;
}

export function text(form: FormData, name: string, label: string, max: number, required = true) {
  const raw = form.get(name);
  if (raw !== null && typeof raw !== "string") throw new FormError(`Enter ${label.toLowerCase()} as text.`);
  const value = raw?.trim() ?? "";
  if (value.length > max || (required && !value) || value.includes("\0")) {
    throw new FormError(`Enter ${label.toLowerCase()} (${max} characters maximum).`);
  }
  return value;
}

export function numberField(form: FormData, name: string, label: string, min: number, max: number, decimals = 0) {
  const raw = String(form.get(name) ?? "").trim();
  const pattern = decimals ? /^\d+(?:\.\d{1,2})?$/ : /^\d+$/;
  const value = Number(raw);
  if (!pattern.test(raw) || value < min || value > max) {
    throw new FormError(`Enter ${label.toLowerCase()} between ${min} and ${max}.`);
  }
  return value;
}

export function optionalNumber(form: FormData, name: string, label: string, min: number, max: number, decimals = 0) {
  return form.get(name) ? numberField(form, name, label, min, max, decimals) : null;
}

export function choose<const T extends string>(value: unknown, choices: readonly T[]): T {
  const choice = choices.find((item) => item === value);
  if (!choice) throw new FormError("Choose a valid option.");
  return choice;
}

export function must<T>(value: T | undefined | null | false, message = "This record is unavailable."): T {
  if (value === undefined || value === null || value === false) throw new FormError(message);
  return value;
}

export function dateField(value: FormDataEntryValue | null) {
  const raw = String(value ?? "");
  const parsed = new Date(`${raw}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== raw) {
    throw new FormError("Enter a valid date.");
  }
  return raw;
}

export function utcTimestamp(date = new Date()) {
  return date.toISOString().replace("T", " ").replace("Z", "000");
}

export function deadline(value: FormDataEntryValue | null) {
  const raw = String(value ?? "");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(raw)) throw new FormError("Enter a deadline in UTC.");
  dateField(raw.slice(0, 10));
  const date = new Date(`${raw.length === 16 ? `${raw}:00` : raw}Z`);
  if (isNaN(+date) || date.toISOString().slice(0, raw.length) !== raw) throw new FormError("Enter a valid deadline.");
  return utcTimestamp(date);
}

export function safeWebUrl(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function points(value: string | null) {
  return value === null ? "—" : String(Number(value));
}

export function displayTimestamp(value: string | null) {
  return value ? `${value.slice(0, 16)} UTC` : "—";
}
