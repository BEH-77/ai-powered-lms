// Rules for uploaded course materials (FR-007) and for how a place in a
// file is written out ("slides 4–9", FR-009 / FR-014).

export const FILE_TYPES = {
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export type FileExtension = keyof typeof FILE_TYPES;

/** FR-007 allows files of up to 100 MB; MAX_UPLOAD_MB can only lower that. */
export const HARD_LIMIT_MB = 100;

export function maxUploadMb(): number {
  const configured = Number(process.env.MAX_UPLOAD_MB);
  if (!Number.isFinite(configured) || configured <= 0) return HARD_LIMIT_MB;
  return Math.min(configured, HARD_LIMIT_MB);
}

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot + 1).toLowerCase();
}

export type UploadCheck =
  | { ok: true; extension: FileExtension; mimeType: string }
  | { ok: false; error: string };

/** Checks type, size and that the content really is a PDF or an Office file. */
export function checkUpload(
  fileName: string,
  sizeBytes: number,
  firstBytes: Uint8Array,
  limitMb = maxUploadMb()
): UploadCheck {
  const extension = extensionOf(fileName);
  if (!(extension in FILE_TYPES)) {
    return { ok: false, error: `${fileName}: only PDF, PPTX and DOCX files can be uploaded.` };
  }
  if (sizeBytes === 0) return { ok: false, error: `${fileName} is empty.` };
  if (sizeBytes > limitMb * 1024 * 1024) {
    return { ok: false, error: `${fileName} is larger than ${limitMb} MB.` };
  }
  const head = Buffer.from(firstBytes.slice(0, 4)).toString("latin1");
  const looksRight = extension === "pdf" ? head === "%PDF" : head.startsWith("PK");
  if (!looksRight) {
    return { ok: false, error: `${fileName} is not a valid ${extension.toUpperCase()} file.` };
  }
  return { ok: true, extension: extension as FileExtension, mimeType: FILE_TYPES[extension as FileExtension] };
}

/** Number of pages (PDF) or slides (PPTX), when it can be read cheaply. */
export function countPages(extension: FileExtension, bytes: Uint8Array): number | null {
  const text = Buffer.from(bytes).toString("latin1");
  if (extension === "pdf") {
    const pages = text.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
    return pages > 0 ? pages : null;
  }
  if (extension === "pptx") {
    const slides = new Set(text.match(/ppt\/slides\/slide\d+\.xml/g) ?? []).size;
    return slides > 0 ? slides : null;
  }
  return null;
}

/** File name without its extension, for display. */
export function displayTitle(fileName: string): string {
  return fileName.replace(/\.(pdf|pptx|docx)$/i, "");
}

/** Lectures and slide decks are cited by slide, everything else by page. */
export function locatorUnit(fileName: string): "slide" | "page" {
  return /\.pptx$/i.test(fileName) || /^(lecture|slides?)\b/i.test(fileName) ? "slide" : "page";
}

/** "slides 4–9", "slide 21", "pages 1–3". */
export function rangeLabel(fileName: string, pageStart: number, pageEnd: number): string {
  const unit = locatorUnit(fileName);
  return pageEnd > pageStart ? `${unit}s ${pageStart}–${pageEnd}` : `${unit} ${pageStart}`;
}

/** "Lecture 07 - Algorithm analysis, slides 10–15". */
export function citation(source: { fileName: string; pageStart: number; pageEnd: number }): string {
  return `${displayTitle(source.fileName)}, ${rangeLabel(source.fileName, source.pageStart, source.pageEnd)}`;
}

/** Link that opens the file at a page (browsers honour #page= for PDFs). */
export function materialHref(materialId: string, page?: number): string {
  return `/api/materials/${materialId}${page ? `#page=${page}` : ""}`;
}
