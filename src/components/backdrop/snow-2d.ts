// Light 2D snowfall for the background inside the app (no three.js there),
// and on the public pages when 3D is not possible. One canvas, a few dozen
// flakes drawn from one pre-rendered sprite, a soft wind from summed sines.
// The canvas follows its own CSS box (the fixed background, 100lvh), so it is
// never stretched on phones; a resize (address bar shown or hidden) rescales
// the flakes where they are instead of restarting the snowfall.

type Flake = { x: number; y: number; r: number; speed: number; phase: number; sway: number };

export type Snow2D = {
  /** Start drawing frames (no-op if already running). */
  play: () => void;
  /** Stop drawing; the last frame stays. */
  pause: () => void;
  /** Light or dark mode (rebuilds only the flake sprite). */
  setDark: (dark: boolean) => void;
  dispose: () => void;
};

const MAX_DPR = 1.5;

function sprite(dark: boolean): HTMLCanvasElement {
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,0.9)");
  // A faint cool rim, so flakes read on bright snow in light mode.
  g.addColorStop(0.7, dark ? "rgba(255,255,255,0.25)" : "rgba(150,165,190,0.35)");
  g.addColorStop(1, "rgba(150,165,190,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export function createSnow2D(canvas: HTMLCanvasElement, options: { dark: boolean }): Snow2D {
  const ctx = canvas.getContext("2d", { alpha: true })!;
  let image = sprite(options.dark);
  let flakes: Flake[] = [];
  let width = 0;
  let height = 0;
  let frame = 0;
  let last = 0;
  let time = 0;

  // Deterministic, like the 3D snow.
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const flake = (): Flake => ({
    x: rand() * width,
    y: rand() * height,
    r: 1.2 + rand() * rand() * 3.2,
    speed: 18 + rand() * 30,
    phase: rand() * Math.PI * 2,
    sway: 6 + rand() * 18,
  });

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
      for (const f of flakes) {
        f.x *= w / width;
        f.y *= h / height;
      }
    }
    width = w;
    height = h;
    const count = Math.round(Math.min(90, Math.max(35, (w * h) / 22000)));
    while (flakes.length < count) flakes.push(flake());
    flakes.length = count;
    draw();
  };

  const draw = () => {
    ctx.clearRect(0, 0, width, height);
    const wind = Math.sin(time * 0.13) * 14 + Math.sin(time * 0.31 + 1.7) * 6;
    for (const f of flakes) {
      const x = f.x + Math.sin(time * 0.6 + f.phase) * f.sway + wind * (f.r / 3);
      const size = f.r * 2.4;
      ctx.globalAlpha = Math.min(1, 0.45 + f.r / 5);
      ctx.drawImage(image, x - size / 2, f.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  };

  const step = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000 || 0);
    last = now;
    time += dt;
    for (const f of flakes) {
      f.y += f.speed * (0.6 + f.r / 4) * dt;
      if (f.y > height + 8) {
        f.y = -8;
        f.x = rand() * width;
      }
    }
    draw();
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
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
      flakes = [];
      ctx.clearRect(0, 0, width, height);
    },
  };
}
