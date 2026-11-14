import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

// NFR-14 (WCAG 2.1 AA, 1.4.3 and 1.4.11): the text and control colours of the
// theme, computed from the tokens in globals.css, so a restyle that breaks
// contrast fails here.

type Rgb = [number, number, number];

const css = readFileSync("src/app/globals.css", "utf8");
const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));

function token(name: string): Rgb {
  const match = root.match(new RegExp(`--${name}:\\s*oklch\\(([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)\\)`));
  assert.ok(match, `token --${name} not found`);
  return oklchToSrgb(Number(match[1]), Number(match[2]), Number(match[3]));
}

/** OKLCH → gamma-encoded sRGB, 0..1 (Björn Ottosson's matrices). */
function oklchToSrgb(l: number, c: number, hueDeg: number): Rgb {
  const h = (hueDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return linear.map((v) => {
    const x = Math.min(1, Math.max(0, v));
    return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  }) as Rgb;
}

/** A colour at `alpha` over a background, as Tailwind's `bg-primary/5` paints it. */
const over = (color: Rgb, alpha: number, background: Rgb): Rgb =>
  color.map((v, i) => v * alpha + background[i] * (1 - alpha)) as Rgb;

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("theme colour contrast (NFR-14, WCAG 1.4.3 / 1.4.11)", () => {
  const card = token("card");
  const page = token("background");
  const primary = token("primary");
  const surfaces: [string, Rgb][] = [
    ["card", card],
    ["page background", page],
    ["muted", token("muted")],
    // Light-blue rows, panels and callouts: bg-primary/5 and /10 on a card.
    ["light-blue row", over(primary, 0.05, card)],
    ["selected row", over(primary, 0.1, card)],
  ];

  it("keeps body, muted and link text at 4.5:1 or more on every surface", () => {
    for (const [textName, text] of [
      ["text", token("foreground")],
      ["muted text", token("muted-foreground")],
      ["link / primary text", primary],
    ] as [string, Rgb][]) {
      for (const [surfaceName, surface] of surfaces) {
        const ratio = contrast(text, surface);
        assert.equal(ratio >= 4.5, true, `${textName} on ${surfaceName}: ${ratio.toFixed(2)}:1`);
      }
    }
  });

  it("keeps button text at 4.5:1 on the primary colour", () => {
    const ratio = contrast(token("primary-foreground"), primary);
    assert.equal(ratio >= 4.5, true, `${ratio.toFixed(2)}:1`);
  });

  it("keeps form field borders at 3:1 against the card (1.4.11)", () => {
    // Field borders use --input; the focus ring adds the primary colour.
    const ratio = contrast(token("input"), card);
    assert.equal(ratio >= 3, true, `input border on card: ${ratio.toFixed(2)}:1`);
    assert.equal(contrast(primary, card) >= 3, true);
  });
});

describe("authentication storage (NFR-10)", () => {
  it("stores no password: sign-in is by one-time email link only", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    assert.equal(/password|passwd|pwd/i.test(schema), false);
    const auth = readFileSync("src/auth.ts", "utf8") + readFileSync("src/auth.config.ts", "utf8");
    assert.equal(/Credentials/.test(auth), false, "no password (credentials) provider");
  });
});
