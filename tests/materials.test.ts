import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mockAi } from "@/lib/ai/mock";
import {
  checkUpload,
  citation,
  countPages,
  locatorUnit,
  materialHref,
  rangeLabel,
} from "@/lib/materials";
import { buildPdf, wrapText } from "@/lib/pdf";

/** Checks that a PDF made by buildPdf is structurally sound. */
function inspectPdf(bytes: Uint8Array) {
  const text = Buffer.from(bytes).toString("latin1");
  assert.equal(text.startsWith("%PDF-1.4"), true);
  assert.equal(text.trimEnd().endsWith("%%EOF"), true);
  const xrefAt = Number(/startxref\n(\d+)\n/.exec(text)![1]);
  assert.equal(text.slice(xrefAt, xrefAt + 4), "xref");
  const count = Number(/xref\n0 (\d+)\n/.exec(text)![1]);
  const entries = text
    .slice(xrefAt)
    .split("\n")
    .slice(2, 2 + count);
  // Every object offset in the table must point at that object's header.
  entries.slice(1).forEach((entry, index) => {
    const offset = Number(entry.slice(0, 10));
    assert.equal(text.startsWith(`${index + 1} 0 obj\n`, offset), true, `object ${index + 1}`);
  });
  // Every stream must be exactly as long as it declares.
  for (const match of text.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
    const start = match.index! + match[0].length;
    assert.equal(text.slice(start + Number(match[1]), start + Number(match[1]) + 10), "\nendstream");
  }
  return { text, pages: countPages("pdf", bytes) };
}

describe("PDF writer", () => {
  it("produces a valid file with one page per page break", () => {
    const { pages, text } = inspectPdf(
      buildPdf([
        { text: "Slide 1", size: 20, bold: true },
        { pageBreak: true },
        { text: "Slide 2 (with brackets) and a back\\slash" },
        { pageBreak: true },
        { text: "Slide 3 — café, n², O(n) ≥ 1" },
      ])
    );
    assert.equal(pages, 3);
    assert.match(text, /\(Slide 2 \\\(with brackets\\\) and a back\\\\slash\)/);
    assert.match(text, /caf\\351/);
    assert.match(text, />= 1/);
  });

  it("starts a new page when the text does not fit", () => {
    const long = Array.from({ length: 120 }, (_, i) => ({ text: `Line ${i + 1}` }));
    assert.equal(inspectPdf(buildPdf(long)).pages, 3);
  });

  it("wraps long lines at spaces and splits very long words", () => {
    assert.deepEqual(wrapText("one two three four", 9), ["one two", "three", "four"]);
    assert.deepEqual(wrapText("abcdefghij", 4), ["abcd", "efgh", "ij"]);
    assert.deepEqual(wrapText("a\nb", 10), ["a", "b"]);
  });
});

describe("upload rules (FR-007)", () => {
  const pdfHead = new TextEncoder().encode("%PDF-1.7");
  const zipHead = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);

  it("accepts PDF, PPTX and DOCX with the right content", () => {
    assert.equal(checkUpload("Lecture 1.pdf", 1000, pdfHead).ok, true);
    assert.equal(checkUpload("Slides.PPTX", 1000, zipHead).ok, true);
    assert.equal(checkUpload("Notes.docx", 1000, zipHead).ok, true);
  });

  it("rejects other types, empty files and renamed files", () => {
    assert.equal(checkUpload("virus.exe", 1000, zipHead).ok, false);
    assert.equal(checkUpload("notes.txt", 1000, pdfHead).ok, false);
    assert.equal(checkUpload("empty.pdf", 0, pdfHead).ok, false);
    assert.equal(checkUpload("fake.pdf", 1000, zipHead).ok, false);
    assert.equal(checkUpload("fake.pptx", 1000, pdfHead).ok, false);
  });

  it("allows exactly 100 MB and rejects anything larger", () => {
    const limit = 100 * 1024 * 1024;
    assert.equal(checkUpload("big.pdf", limit, pdfHead, 100).ok, true);
    const tooBig = checkUpload("big.pdf", limit + 1, pdfHead, 100);
    assert.equal(tooBig.ok, false);
    if (!tooBig.ok) assert.match(tooBig.error, /larger than 100 MB/);
  });

  it("counts PPTX slides from the archive listing", () => {
    const fake = new TextEncoder().encode(
      "PK ppt/slides/slide1.xml ppt/slides/slide2.xml ppt/slides/slide1.xml ppt/slides/_rels/x"
    );
    assert.equal(countPages("pptx", fake), 2);
    assert.equal(countPages("docx", fake), null);
  });
});

describe("source citations (FR-009, FR-014)", () => {
  it("cites lectures by slide and other files by page", () => {
    assert.equal(locatorUnit("Lecture 07 - Algorithm analysis.pdf"), "slide");
    assert.equal(locatorUnit("deck.pptx"), "slide");
    assert.equal(locatorUnit("Reading 4 - Realism.pdf"), "page");
    assert.equal(rangeLabel("Lecture 07.pdf", 4, 9), "slides 4–9");
    assert.equal(rangeLabel("Lecture 07.pdf", 21, 21), "slide 21");
    assert.equal(
      citation({ fileName: "Reading 4 - Realism.pdf", pageStart: 1, pageEnd: 8 }),
      "Reading 4 - Realism, pages 1–8"
    );
    assert.equal(materialHref("abc", 12), "/api/materials/abc#page=12");
  });
});

describe("simulated concept extraction (FR-009)", () => {
  it("returns the known concepts and slide ranges for a recognized file", async () => {
    const proposals = await mockAi.proposeConcepts({
      courseCode: "CSC 2302",
      fileName: "Lecture 07 - Algorithm analysis.pdf",
      pageCount: 22,
    });
    assert.deepEqual(
      proposals.map((p) => [p.name, p.pageStart, p.pageEnd]),
      [
        ["Time complexity", 4, 9],
        ["Nested loops", 10, 15],
        ["Recursion", 16, 20],
        ["Binary trees", 21, 21],
      ]
    );
  });

  it("matches course concepts named in the file name", async () => {
    const proposals = await mockAi.proposeConcepts({
      courseCode: "CSC 2302",
      fileName: "Extra practice - recursion and linked lists.pptx",
      pageCount: 10,
    });
    assert.deepEqual(
      proposals.map((p) => [p.name, p.pageStart, p.pageEnd]),
      [
        ["Recursion", 1, 5],
        ["Linked lists", 6, 10],
      ]
    );
  });

  it("proposes generic concepts with page ranges for unknown material", async () => {
    const proposals = await mockAi.proposeConcepts({
      courseCode: "CSC 3324",
      fileName: "Lecture 02 - Requirements engineering.pdf",
      pageCount: 12,
    });
    assert.equal(proposals.length, 3);
    assert.equal(proposals[0].name, "Requirements engineering: core definitions");
    assert.deepEqual([proposals[0].pageStart, proposals[2].pageEnd], [1, 12]);
    for (const p of proposals) assert.equal(p.pageStart <= p.pageEnd, true);
  });

  it("never proposes a page outside a file with an unknown page count", async () => {
    const proposals = await mockAi.proposeConcepts({
      courseCode: "XYZ 1000",
      fileName: "Notes.docx",
      pageCount: null,
    });
    for (const p of proposals) assert.deepEqual([p.pageStart, p.pageEnd], [1, 1]);
  });
});
