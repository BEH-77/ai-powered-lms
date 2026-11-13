// Automated accessibility audit of a server-rendered page (NFR-14, WCAG 2.1 AA).
// It checks what can be read from the HTML alone; colour contrast is checked
// on the theme tokens (tests/contrast.test.ts) and keyboard use in a browser.
// `npm run smoke` runs it on every page it opens.

/**
 * React streams parts of a page later in the response: the part is sent as
 * `<div hidden id="S:n">…</div>` and a script moves it into the placeholder
 * `<template id="P:n"></template>`. Does the same move, so the audit reads the
 * page as the browser shows it.
 */
export function resolveStreamedSegments(html: string): string {
  let out = html;
  for (;;) {
    // React numbers the parts in hexadecimal: S:9 is followed by S:a, S:b …
    const start = out.search(/<div hidden(?:="")? id="S:[0-9a-f]+">/);
    if (start < 0) return out;
    const open = out.slice(start).match(/^<div[^>]*id="S:([0-9a-f]+)">/)!;
    // Find the matching </div>, counting nested divs.
    const tags = /<div\b[^>]*>|<\/div>/gi;
    tags.lastIndex = start + open[0].length;
    let depth = 1;
    let end = -1;
    for (let tag = tags.exec(out); tag; tag = tags.exec(out)) {
      depth += tag[0].startsWith("</") ? -1 : 1;
      if (depth === 0) {
        end = tag.index;
        break;
      }
    }
    if (end < 0) return out;
    const content = out.slice(start + open[0].length, end);
    const placeholder = `<template id="P:${open[1]}"></template>`;
    // Without a placeholder (the content of a Suspense boundary) the content
    // stays where it is, only unwrapped, and is audited there.
    const rest = out.slice(0, start) + (out.includes(placeholder) ? "" : content) + out.slice(end + "</div>".length);
    out = rest.includes(placeholder) ? rest.replace(placeholder, () => content) : rest;
  }
}

/** Problems found in one page, in words; empty when none. */
export function auditHtml(html: string): string[] {
  const problems: string[] = [];
  // Scripts and templates carry markup that is not on the page (yet).
  const page = resolveStreamedSegments(html)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<template[\s\S]*?<\/template>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const textOf = (fragment: string) =>
    fragment
      .replace(/<svg[\s\S]*?<\/svg>/gi, "")
      .replace(/<[^>]+>/g, "")
      .replace(/&[a-z#0-9]+;/gi, "x")
      .trim();
  const attr = (tag: string, name: string) =>
    tag.match(new RegExp(`\\s${name}="([^"]*)"`, "i"))?.[1] ?? null;
  const hidden = (tag: string) => /\saria-hidden="true"/i.test(tag) || /\shidden(\s|>|=)/i.test(tag);

  // WCAG 3.1.1: the page language.
  if (/<html\b/i.test(html) && !/<html\b[^>]*\slang="[a-z]{2}/i.test(html)) {
    problems.push("<html> has no lang attribute");
  }
  // WCAG 2.4.2 / 1.3.1: a title, and one main heading.
  if (/<html\b/i.test(html) && !/<title>[^<]+<\/title>/i.test(html)) problems.push("the page has no <title>");
  const h1 = (page.match(/<h1\b/gi) ?? []).length;
  if (h1 !== 1) problems.push(`${h1} <h1> headings (expected exactly one)`);

  // WCAG 4.1.1: ids are unique (labels and ARIA references depend on it).
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) problems.push(`duplicate id "${id}"`);
    seen.add(id);
  }
  const labelled = new Set([...page.matchAll(/<label\b[^>]*\sfor="([^"]+)"/gi)].map((m) => m[1]));

  // WCAG 1.3.1 / 4.1.2: every form control has a name.
  for (const match of page.matchAll(/<(input|select|textarea)\b[^>]*>/gi)) {
    const tag = match[0];
    const type = (attr(tag, "type") ?? "text").toLowerCase();
    if (["hidden", "submit", "button", "reset", "image"].includes(type) || hidden(tag)) continue;
    const id = attr(tag, "id");
    const named =
      (id !== null && labelled.has(id)) ||
      attr(tag, "aria-label") ||
      attr(tag, "aria-labelledby") ||
      attr(tag, "title") ||
      // A control inside its <label> element.
      /<label\b(?:(?!<\/label>)[\s\S])*$/i.test(page.slice(0, match.index));
    if (!named) problems.push(`a ${match[1].toLowerCase()} (${attr(tag, "name") ?? id ?? type}) has no label`);
  }

  // WCAG 4.1.2 / 2.4.4: buttons and links say what they do.
  for (const match of page.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const [, element, attrs, inner] = match;
    if (hidden(`<x${attrs}>`)) continue;
    if (element.toLowerCase() === "a" && !/\shref=/i.test(attrs)) continue;
    const name =
      textOf(inner) ||
      attr(`<x${attrs}>`, "aria-label") ||
      attr(`<x${attrs}>`, "title") ||
      /<img\b[^>]*\salt="[^"]+"/i.test(inner);
    if (!name) problems.push(`a ${element.toLowerCase() === "a" ? "link" : "button"} has no accessible name`);
  }

  // WCAG 1.1.1: images have a text alternative (alt="" marks a decorative one).
  for (const match of page.matchAll(/<img\b[^>]*>/gi)) {
    if (!/\salt="/i.test(match[0])) problems.push("an image has no alt attribute");
  }
  // WCAG 2.4.3: no positive tabindex (it breaks the reading order).
  if (/\stabindex="[1-9]/i.test(page)) problems.push("a positive tabindex changes the focus order");
  return [...new Set(problems)];
}
