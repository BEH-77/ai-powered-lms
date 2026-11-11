// A very small PDF writer: left-aligned text with word wrap, bold, sizes,
// page breaks and a footer. Enough for the practice-history export (FR-032)
// and for the demo lecture files created by the seed. No dependencies.

export type PdfBlock =
  | {
      text: string;
      size?: number;
      bold?: boolean;
      indent?: number;
      /** Extra space above the block, in points. */
      spaceBefore?: number;
      muted?: boolean;
    }
  | { pageBreak: true };

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 56;
const FOOTER_SPACE = 28;

// Characters outside ASCII that the standard PDF fonts can show (WinAnsi).
const WIN_ANSI: Record<string, number> = {
  "€": 0x80,
  "…": 0x85,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
};
const REPLACEMENTS: Record<string, string> = {
  "≥": ">=",
  "≤": "<=",
  "→": "->",
  "★": "*",
  "✓": "v",
  "\t": "    ",
};

/** Encodes text as a PDF string literal in WinAnsi. */
function pdfString(text: string): string {
  let out = "";
  for (const char of text) {
    const replaced = REPLACEMENTS[char] ?? char;
    for (const c of replaced) {
      const code = c.charCodeAt(0);
      if (c === "(" || c === ")" || c === "\\") out += `\\${c}`;
      else if (code >= 32 && code < 127) out += c;
      else if (WIN_ANSI[c] !== undefined) out += `\\${WIN_ANSI[c].toString(8).padStart(3, "0")}`;
      else if (code >= 0xa0 && code <= 0xff) out += `\\${code.toString(8).padStart(3, "0")}`;
      else if (code >= 127) out += "?";
    }
  }
  return `(${out})`;
}

/** Breaks text into lines of at most `maxChars` characters, at spaces when possible. */
export function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      let rest = word;
      while (rest.length > maxChars) {
        if (line) {
          lines.push(line);
          line = "";
        }
        lines.push(rest.slice(0, maxChars));
        rest = rest.slice(maxChars);
      }
      if (line === "") line = rest;
      else if (line.length + 1 + rest.length <= maxChars) line += ` ${rest}`;
      else {
        lines.push(line);
        line = rest;
      }
    }
    lines.push(line);
  }
  return lines;
}

export function buildPdf(blocks: PdfBlock[], options: { footer?: string } = {}): Uint8Array {
  // 1. Lay the blocks out into pages of drawing commands.
  const pages: string[][] = [[]];
  let y = PAGE_HEIGHT - MARGIN;
  const newPage = () => {
    pages.push([]);
    y = PAGE_HEIGHT - MARGIN;
  };

  for (const block of blocks) {
    if ("pageBreak" in block) {
      newPage();
      continue;
    }
    const size = block.size ?? 11;
    const indent = block.indent ?? 0;
    const lineHeight = size * 1.42;
    // Helvetica averages about half the font size per character.
    const charWidth = size * (block.bold ? 0.56 : 0.51);
    const maxChars = Math.max(10, Math.floor((PAGE_WIDTH - 2 * MARGIN - indent) / charWidth));
    y -= block.spaceBefore ?? 0;
    for (const line of wrapText(block.text, maxChars)) {
      if (y - lineHeight < MARGIN + FOOTER_SPACE) newPage();
      y -= lineHeight;
      const gray = block.muted ? "0.42 g" : "0 g";
      pages[pages.length - 1].push(
        `BT ${gray} /${block.bold ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${MARGIN + indent} ${y.toFixed(1)} Tm ${pdfString(line)} Tj ET`
      );
    }
  }
  // A trailing page break must not leave an empty last page.
  if (pages.length > 1 && pages[pages.length - 1].length === 0) pages.pop();

  // 2. Write the objects: catalog, page tree, two fonts, then a page and a
  // content stream per page.
  const objects: string[] = [];
  const pageObjectNumber = (index: number) => 5 + index * 2;
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages
      .map((_, i) => `${pageObjectNumber(i)} 0 R`)
      .join(" ")}] >>`
  );
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objects.push(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
  );
  pages.forEach((commands, index) => {
    const footer = `${options.footer ? `${options.footer}  |  ` : ""}Page ${index + 1} of ${pages.length}`;
    const stream = [
      ...commands,
      `BT 0.42 g /F1 9 Tf 1 0 0 1 ${MARGIN} ${MARGIN - 8} Tm ${pdfString(footer)} Tj ET`,
    ].join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageObjectNumber(index) + 1} 0 R >>`
    );
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  // 3. Assemble the file with its cross-reference table. Everything is
  // ASCII, so string length equals byte length.
  let file = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(file.length);
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) file += `${String(offset).padStart(10, "0")} 00000 n \n`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(file, "latin1"));
}
