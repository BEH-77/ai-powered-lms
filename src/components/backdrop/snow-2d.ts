// Snowfall for the page background, every page (design v3): ONE 2D canvas, no
// library. Three depth layers drawn from pre-rendered sprites:
//   far  – many small, faint, slow flakes that barely sway;
//   mid  – medium flakes;
//   near – a few larger, brighter, slightly faster flakes that sway and drift most.
// A gusty wind (summed sines) pushes each layer by its depth, every flake has
// its own drift and sway, and with a mouse the layers shift by depth
// (parallax) on the public pages. Light mode draws each flake with a faint
// dark rim so it reads on the white snowy photo; dark mode with a soft glow.
// The canvas sits behind the glass panels (z-index -1), so flakes never cross
// text or fields. It follows its own CSS box (100lvh), so it is never
// stretched on phones; a resize keeps flakes where they are. If frames get
// slow the flake count steps down (never below 35 %).

type Flake = {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  alpha: number;
  sway: number;
  freq: number;
  phase: number;
};

type LayerSpec = {
  /** Flakes per square pixel of window, and the most a layer may have. */
  perPixel: number;
  max: number;
  min: number;
  r: [number, number];
  speed: [number, number];
  alpha: [number, number];
  sway: [number, number];
  freq: [number, number];
  /** How strongly the wind moves this layer, and how far it shifts with the cursor (px). */
  wind: number;
  parallax: number;
};

const LAYERS: LayerSpec[] = [
  { perPixel: 1 / 7000, max: 220, min: 30, r: [1.1, 1.8], speed: [10, 18], alpha: [0.45, 0.65], sway: [3, 8], freq: [0.18, 0.4], wind: 0.35, parallax: 2 },
  { perPixel: 1 / 15000, max: 110, min: 15, r: [2, 3.1], speed: [20, 34], alpha: [0.75, 0.92], sway: [8, 16], freq: [0.25, 0.55], wind: 0.7, parallax: 5 },
  { perPixel: 1 / 60000, max: 30, min: 4, r: [3.6, 5.4], speed: [38, 58], alpha: [0.9, 1], sway: [14, 26], freq: [0.3, 0.7], wind: 1.15, parallax: 11 },
];

export type Snow2D = {
  /** Start drawing frames (no-op if already running). */
  play: () => void;
  /** Stop drawing; the last frame stays. */
  pause: () => void;
  /** Light or dark mode (rebuilds only the flake sprite). */
  setDark: (dark: boolean) => void;
  /** How much snow: 1 = normal, less on data-heavy pages, more on the public pages. */
  setDensity: (density: number) => void;
  /** Cursor position, -1…1 on each axis (0, 0 = centred), for the depth parallax. */
  setParallax: (x: number, y: number) => void;
  dispose: () => void;
};

const MAX_DPR = 1.5;
const SPRITE = 48;

function sprite(dark: boolean): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SPRITE;
  const ctx = canvas.getContext("2d")!;
  const c = SPRITE / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  if (dark) {
    // A bright core in a soft glow.
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.32, "rgba(255,255,255,0.95)");
    g.addColorStop(0.5, "rgba(235,242,255,0.45)");
    g.addColorStop(1, "rgba(235,242,255,0)");
  } else {
    // A bright core with a faint slate rim: visible on white snow and grey sky alike.
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.36, "rgba(255,255,255,0.98)");
    g.addColorStop(0.47, "rgba(60,74,96,0.55)");
    g.addColorStop(0.66, "rgba(60,74,96,0.14)");
    g.addColorStop(1, "rgba(70,86,110,0)");
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SPRITE, SPRITE);
  return canvas;
}

export function createSnow2D(
  canvas: HTMLCanvasElement,
  options: { dark: boolean; density?: number }
): Snow2D {
  const ctx = canvas.getContext("2d", { alpha: true })!;
  let image = sprite(options.dark);
  let layers: Flake[][] = LAYERS.map(() => []);
  let density = options.density ?? 1;
  let quality = 1;
  let width = 0;
  let height = 0;
  let frame = 0;
  let last = 0;
  let time = 0;
  let px = 0;
  let py = 0;
  let tx = 0;
  let ty = 0;
  // Frame-time watch for the automatic quality step-down.
  let slowFrames = 0;
  let watched = 0;

  // Deterministic, so screenshots of the same moment match.
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const between = ([a, b]: [number, number]) => a + rand() * (b - a);

  const flake = (spec: LayerSpec, anywhere: boolean): Flake => ({
    x: rand() * width,
    y: anywhere ? rand() * height : -10 - rand() * 40,
    r: between(spec.r),
    speed: between(spec.speed),
    drift: (rand() - 0.5) * 10,
    alpha: between(spec.alpha),
    sway: between(spec.sway),
    freq: between(spec.freq),
    phase: rand() * Math.PI * 2,
  });

  const populate = () => {
    const area = width * height;
    LAYERS.forEach((spec, i) => {
      const wanted = Math.max(spec.min, Math.min(spec.max, area * spec.perPixel));
      const count = Math.round(wanted * density * quality);
      const list = layers[i];
      while (list.length < count) list.push(flake(spec, true));
      list.length = count;
    });
  };

  const fit = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 1 || h < 1) return;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (width && height) {
      // Keep each flake where it is, in proportion to the new size.
      for (const list of layers) {
        for (const f of list) {
          f.x *= w / width;
          f.y *= h / height;
        }
      }
    }
    width = w;
    height = h;
    populate();
    draw();
  };

  const wind = () => Math.sin(time * 0.11) * 16 + Math.sin(time * 0.37 + 1.7) * 7 + Math.sin(time * 0.93 + 0.4) * 2.5;

  const draw = () => {
    ctx.clearRect(0, 0, width, height);
    LAYERS.forEach((spec, i) => {
      const ox = px * spec.parallax;
      const oy = py * spec.parallax * 0.6;
      for (const f of layers[i]) {
        const x = f.x + Math.sin(time * f.freq * Math.PI * 2 * 0.25 + f.phase) * f.sway + ox;
        const size = f.r * 3.6;
        ctx.globalAlpha = f.alpha;
        ctx.drawImage(image, x - size / 2, f.y + oy - size / 2, size, size);
      }
    });
    ctx.globalAlpha = 1;
  };

  const step = (now: number) => {
    const raw = (now - last) / 1000 || 0;
    const dt = Math.min(0.1, raw);
    last = now;
    time += dt;
    // Ease the parallax towards the cursor.
    const ease = 1 - Math.exp(-dt * 2.4);
    px += (tx - px) * ease;
    py += (ty - py) * ease;
    const gust = wind();
    LAYERS.forEach((spec, i) => {
      for (const f of layers[i]) {
        f.y += f.speed * dt;
        f.x += (f.drift + gust * spec.wind) * dt;
        if (f.y > height + 12) {
          f.y = -12;
          f.x = rand() * width;
        }
        if (f.x > width + 30) f.x -= width + 60;
        else if (f.x < -30) f.x += width + 60;
      }
    });
    draw();
    // Step the count down if frames keep running long (a busy or slow device).
    if (time > 2 && quality > 0.35) {
      watched++;
      if (raw > 0.024) slowFrames++;
      if (watched >= 90) {
        if (slowFrames > 30) {
          quality = Math.max(0.35, quality * 0.75);
          populate();
        }
        watched = 0;
        slowFrames = 0;
      }
    }
    frame = requestAnimationFrame(step);
  };

  const observer = new ResizeObserver(fit);
  observer.observe(canvas);
  fit();

  return {
    play() {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    },
    pause() {
      cancelAnimationFrame(frame);
      frame = 0;
    },
    setDark(dark) {
      image = sprite(dark);
      draw();
    },
    setDensity(next) {
      if (next === density) return;
      density = next;
      populate();
      draw();
    },
    setParallax(x, y) {
      tx = Math.max(-1, Math.min(1, x));
      ty = Math.max(-1, Math.min(1, y));
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
      layers = LAYERS.map(() => []);
      ctx.clearRect(0, 0, width, height);
    },
  };
}
