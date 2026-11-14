// After a form submit, pages redirect back with ?notice= or ?error= and
// show the message in a <Flash> banner.

export function withFlash(path: string, flash: { notice?: string; error?: string }): string {
  const [base, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  params.delete("notice");
  params.delete("error");
  if (flash.notice) params.set("notice", flash.notice);
  if (flash.error) params.set("error", flash.error);
  const text = params.toString();
  return text ? `${base}?${text}` : base;
}

/** Reads a trimmed text field from a submitted form. */
export function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}
