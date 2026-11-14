import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

// NFR-14 (WCAG 2.1 AA, 1.4.3 and 1.4.11): the text and control colours of
// every theme and mode, computed from the tokens in globals.css, so a
// restyle that breaks contrast fails here.

type Rgb = [number, number, number];

const css = readFileSync("src/app/globals.css", "utf8");

/** Top-level rule bodies by selector (nested @media rules are skipped). */
const blocks = new Map<string, string>();
for (const match of css.matchAll(/^(\S[^\n{]*?)\s*\{([^}]*)\}/gm)) {
  if (!blocks.has(match[1])) blocks.set(match[1], match[2]);
}

// The four token blocks: Cedar Hall and Winter Quad, light and dark.
const THEMES = {
  "Cedar Hall light": ":root",
  "Cedar Hall dark": '[data-mode="dark"]',
  "Winter Quad light": '[data-theme="winter"]',
  "Winter Quad dark": '[data-theme="winter"][data-mode="dark"]',
} as const;

/**
 * The darkest and brightest colours of the campus background as seen through
 * frosted glass: the per-channel minimum and maximum of the campus photo
 * blurred by 12 px (less than the panels' own backdrop blur, so on the safe
 * side). Measured on the first background photo; the current one
 * (campus-bg-*, scripts/campus-backdrop.py prints its extremes: (28,32,32)
 * and (220,229,239)) lies inside this range, so these stay the worst case.
 */
const PHOTO_EXTREMES: Rgb[] = [
  [13 / 255, 20 / 255, 15 / 255],
  [235 / 255, 239 / 255, 248 / 255],
];

function block(selector: string): string {
  const body = blocks.get(selector);
  assert.ok(body, `no rule for ${selector} in globals.css`);
  return body;
}

function colourTokens(body: string): string[] {
  return [...body.matchAll(/--([\w-]+):\s*oklch\(/g)].map((m) => m[1]).sort();
}

function tokenIn(body: string, name: string): Rgb {
  const match = body.match(new RegExp(`--${name}:\\s*oklch\\(([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)\\)`));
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
  it("defines the same colour tokens in all four theme blocks", () => {
    const expected = colourTokens(block(":root"));
    assert.equal(expected.length > 40, true);
    for (const [name, selector] of Object.entries(THEMES)) {
      assert.deepEqual(colourTokens(block(selector)), expected, `${name} is missing tokens`);
    }
  });

  for (const [name, selector] of Object.entries(THEMES) as [keyof typeof THEMES, string][]) {
    describe(name, () => {
      const body = block(selector);
      const token = (t: string) => tokenIn(body, t);
      const card = token("card");
      const primary = token("primary");
      const surfaces: [string, Rgb][] = [
        ["card", card],
        ["page background", token("background")],
        ["muted", token("muted")],
        // Tinted rows, panels and selected items: bg-primary/5 and /10 on a card.
        ["tinted row", over(primary, 0.05, card)],
        ["selected row", over(primary, 0.1, card)],
      ];

      it("keeps body, muted, link, ornament and error text at 4.5:1 on every surface", () => {
        for (const text of ["foreground", "muted-foreground", "primary", "ornament-ink", "destructive"]) {
          for (const [surfaceName, surface] of surfaces) {
            const ratio = contrast(token(text), surface);
            assert.equal(ratio >= 4.5, true, `${text} on ${surfaceName}: ${ratio.toFixed(2)}:1`);
          }
        }
      });

      it("keeps button text at 4.5:1 on the primary colour", () => {
        const ratio = contrast(token("primary-foreground"), primary);
        assert.equal(ratio >= 4.5, true, `${ratio.toFixed(2)}:1`);
      });

      it("keeps status text at 4.5:1 on its own background (pills, callouts, banners)", () => {
        for (const status of ["ok", "warn", "danger", "info"]) {
          const ratio = contrast(token(`${status}-ink`), token(`${status}-soft`));
          assert.equal(ratio >= 4.5, true, `${status}-ink on ${status}-soft: ${ratio.toFixed(2)}:1`);
        }
      });

      it("keeps sidebar, sign-in panel and welcome banner text at 4.5:1", () => {
        const sidebar = token("sidebar");
        const accent = token("sidebar-accent");
        for (const text of ["sidebar-foreground", "sidebar-muted", "sidebar-primary"]) {
          for (const [bgName, bg] of [["sidebar", sidebar], ["active item", accent]] as [string, Rgb][]) {
            const ratio = contrast(token(text), bg);
            assert.equal(ratio >= 4.5, true, `${text} on ${bgName}: ${ratio.toFixed(2)}:1`);
          }
        }
        assert.equal(contrast(token("sidebar-accent-foreground"), accent) >= 4.5, true);
        // Banner subtitle: sidebar text at 85% on the brand surface.
        const subtitle = over(token("sidebar-foreground"), 0.85, sidebar);
        assert.equal(contrast(subtitle, sidebar) >= 4.5, true);
      });

      it("keeps form field borders and the focus colour at 3:1 against the card (1.4.11)", () => {
        const ratio = contrast(token("input"), card);
        assert.equal(ratio >= 3, true, `input border on card: ${ratio.toFixed(2)}:1`);
        assert.equal(contrast(primary, card) >= 3, true);
      });

      // Text on frosted glass: the panel colour at --glass-* over the page
      // colour at --overlay over the darkest and brightest parts of the photo.
      const percent = (tokenName: string) => {
        const value = body.match(new RegExp(`--${tokenName}:\\s*(\\d+)%`));
        assert.ok(value, `--${tokenName} not found in ${name}`);
        return Number(value[1]) / 100;
      };
      const throughGlass = (panel: Rgb, glass: number, pixel: Rgb) =>
        over(panel, glass, over(token("background"), percent("overlay"), pixel));

      it("keeps all text on the frosted cards at 4.5:1 over any part of the photo", () => {
        for (const pixel of PHOTO_EXTREMES) {
          const glass = throughGlass(card, percent("glass-card"), pixel);
          // Plain card, and the tinted and selected rows inside it.
          for (const surface of [glass, over(primary, 0.05, glass), over(primary, 0.1, glass)]) {
            for (const text of ["foreground", "muted-foreground", "primary", "ornament-ink", "destructive"]) {
              const ratio = contrast(token(text), surface);
              assert.equal(ratio >= 4.5, true, `${text} on a glass card: ${ratio.toFixed(2)}:1`);
            }
          }
        }
      });

      // Glass while snow falls: no blur, so a white flake or the darkest pine
      // can sit right behind the text: tested over pure black and white.
      it("keeps text on the unblurred glass (while snow falls) at 4.5:1 over any colour", () => {
        const root = block(":root");
        const strength = (tokenName: string) => {
          const value = root.match(new RegExp(`--${tokenName}:\\s*(\\d+)%`));
          assert.ok(value, `--${tokenName} not found in :root`);
          return Number(value[1]) / 100;
        };
        for (const pixel of [[0, 0, 0], [1, 1, 1]] as Rgb[]) {
          const heroCard = over(card, strength("glass-still-card"), pixel);
          for (const text of ["foreground", "muted-foreground", "primary", "ornament-ink"]) {
            const ratio = contrast(token(text), heroCard);
            assert.equal(ratio >= 4.5, true, `${text} on the still card: ${ratio.toFixed(2)}:1`);
          }
          const heroShell = over(token("sidebar"), strength("glass-still-shell"), pixel);
          for (const text of ["sidebar-foreground", "sidebar-muted", "sidebar-primary"]) {
            const ratio = contrast(token(text), heroShell);
            assert.equal(ratio >= 4.5, true, `${text} on the still shell: ${ratio.toFixed(2)}:1`);
          }
        }
      });

      it("keeps the text of the frosted shell (sidebar, top bar, headers) at 4.5:1", () => {
        for (const pixel of PHOTO_EXTREMES) {
          const glass = throughGlass(token("sidebar"), percent("glass-shell"), pixel);
          for (const text of ["sidebar-foreground", "sidebar-muted", "sidebar-primary"]) {
            const ratio = contrast(token(text), glass);
            assert.equal(ratio >= 4.5, true, `${text} on the glass shell: ${ratio.toFixed(2)}:1`);
          }
        }
      });
    });
  }
});

describe("authentication storage (NFR-10)", () => {
  it("stores no password: sign-in is by one-time email link only", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    assert.equal(/password|passwd|pwd/i.test(schema), false);
    const auth = readFileSync("src/auth.ts", "utf8") + readFileSync("src/auth.config.ts", "utf8");
    assert.equal(/Credentials/.test(auth), false, "no password (credentials) provider");
  });
});
