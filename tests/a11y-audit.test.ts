import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditHtml, resolveStreamedSegments } from "../scripts/a11y-audit";

const page = (body: string) =>
  `<!DOCTYPE html><html lang="en"><head><title>Test · Schola</title></head><body>${body}</body></html>`;

describe("automated accessibility audit (NFR-14)", () => {
  it("accepts a page with labelled controls and named buttons and links", () => {
    const html = page(`
      <h1>Grade review</h1>
      <label for="q">Your question</label><input id="q" name="q">
      <input type="hidden" name="courseId" value="x">
      <input type="search" aria-label="Search">
      <label class="row"><input type="checkbox" name="c"> Recursion</label>
      <button type="submit">Ask</button>
      <button aria-label="Open menu"><svg></svg></button>
      <a href="/x">Open</a><a>not a link</a>
      <img src="a.png" alt="">
      <script>const s = "<h1>not on the page</h1>";</script>`);
    assert.deepEqual(auditHtml(html), []);
  });

  it("reads streamed parts of a page where the browser puts them", () => {
    // React sent the link's text later in the response (seen on the feedback queue).
    const html = page(`
      <h1>Feedback</h1>
      <a href="/x"><template id="P:6"></template><template id="P:7"></template></a>
      <div hidden id="S:6"><div><span>Hamza Bennani</span></div></div>
      <div hidden id="S:7"><span>Draft</span><template id="P:8"></template></div>
      <div hidden id="S:8"><a href="/y">Open</a></div>
      <div hidden id="S:9"><button>Ask</button></div>`);
    assert.equal(
      resolveStreamedSegments(html).replace(/\s+/g, " ").includes(
        '<a href="/x"><div><span>Hamza Bennani</span></div><span>Draft</span><a href="/y">Open</a></a>'
      ),
      true
    );
    assert.deepEqual(auditHtml(html), []);
    // Without its streamed text the link is still reported.
    assert.deepEqual(auditHtml(page(`<h1>F</h1><a href="/x"><template id="P:1"></template></a>`)), [
      "a link has no accessible name",
    ]);
  });

  it("finds the usual failures", () => {
    const html = `<!DOCTYPE html><html><body>
      <h1>One</h1><h1>Two</h1>
      <input id="a" name="title"><select name="course"></select>
      <button><svg></svg></button><a href="/x"><svg></svg></a>
      <img src="a.png"><div id="a"></div><span tabindex="2"></span>
    </body></html>`;
    assert.deepEqual(auditHtml(html), [
      "<html> has no lang attribute",
      "the page has no <title>",
      "2 <h1> headings (expected exactly one)",
      'duplicate id "a"',
      "a input (title) has no label",
      "a select (course) has no label",
      "a button has no accessible name",
      "a link has no accessible name",
      "an image has no alt attribute",
      "a positive tabindex changes the focus order",
    ]);
  });
});
