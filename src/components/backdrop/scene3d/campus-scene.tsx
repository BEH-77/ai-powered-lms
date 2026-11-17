"use client";

// The 3D campus scene behind the landing page and the sign-in sheet. Loaded
// on demand by CampusBackdrop (never part of the app's own pages), drawn into
// one canvas over the static photo:
//
//   plate     the photo with the two near trees filled in: sky, buildings and
//             bare trees at the far depth, the lawn receding from the bottom
//             edge to the kerb (a real ground plane, so near snow shifts most);
//   far snow  flakes between the buildings and the near trees;
//   pine      the right-hand pine, cut out; its crown leans towards the camera;
//   cedar     the left-hand cedar, cut out, nearest;
//   near snow flakes in front of everything.
//
// Layers are drawn back to front (no depth buffer). At rest they rebuild the
// photo exactly, so the hand-over from the static background is a plain fade.
// The camera follows the cursor a little (mouse only), eases down and forward
// as the landing page scrolls, moves into the campus on the way to sign-in
// (the `push` prop), and sways by a pixel on its own.
//
// Budget: pixel ratio at most 1.5 (then 1 if frames run long, then the scene
// gives up and the 2D background returns); frames are drawn only while
// `running`; everything is disposed when the component unmounts.

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { LAYER_FRAGMENT, LAYER_VERTEX, SNOW_FRAGMENT, SNOW_VERTEX } from "./shaders";

export type SceneVariant = "landing" | "signin";

export type CampusSceneProps = {
  variant: SceneVariant;
  /** How far the camera has moved into the campus (src/lib/depth.ts): further on sign-in and "check your email". */
  push: number;
  /** Draw frames (false: tab hidden, someone is typing). The last frame stays. */
  running: boolean;
  dark: boolean;
  /** Changes with the theme or mode: the page colour is read again from CSS. */
  appearance: string;
  /** The first frame is on the canvas: it may be faded in. */
  onReady: () => void;
  /** No WebGL, a lost context, a failed download or frames far too slow: use the 2D background. */
  onFail: () => void;
};

const PHOTO = "/images/campus/campus-bg-1280.webp";
const PLATE = "/images/campus/campus-plate-1280.webp";
const MATTE = "/images/campus/campus-matte-1280.webp";
const PHOTO_ASPECT = 1280 / 853;
/** Same zoom as .campus-backdrop__photo (globals.css). */
const ZOOM = 1.05;
const FOV = 50;
const MAX_DPR = 1.5;

// Depths, in scene units from the resting camera.
const FAR = 10; // buildings, bare trees, sky
const LAWN_NEAR = 2; // the lawn at the bottom edge of the photo
const KERB = 1 - 492 / 853; // photo height (0 = bottom) where the lawn ends
const HORIZON = (KERB * FAR) / (FAR - LAWN_NEAR); // so the lawn reaches FAR exactly at the kerb
const CEDAR = 3.2;
const PINE_CROWN = 5;

/** What differs between the two pages: sign-in is the lighter version. */
const LOOK: Record<SceneVariant, { sway: number; scroll: number; density: number; light: number }> = {
  // sway 0.035 = the cedar shifts about 9 px and the buildings 3 px on a 768 px high window.
  landing: { sway: 0.035, scroll: 1, density: 1, light: 0.03 },
  signin: { sway: 0.02, scroll: 0, density: 0.45, light: 0.012 },
};

type Shared = {
  uCover: { value: THREE.Vector2 };
  uView: { value: THREE.Vector2 };
  uPixels: { value: number };
  uTime: { value: number };
  uWind: { value: number };
  uPage: { value: THREE.Vector3 };
  uOverlay: { value: number };
  uLight: { value: number };
  uDensity: { value: number };
  uDark: { value: number };
  uSoftAt: { value: number };
};

type Rig = { group: THREE.Group; shared: Shared; dispose: () => void };

/** A flat grid whose positions are photo coordinates (u0…u1, v0…v1). */
function grid(u0: number, u1: number, columns: number, rows: number): THREE.BufferGeometry {
  const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
  const index: number[] = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) {
      const i = (r * (columns + 1) + c) * 3;
      positions[i] = u0 + ((u1 - u0) * c) / columns;
      positions[i + 1] = r / rows;
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const a = r * (columns + 1) + c;
      const b = a + columns + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

/** Flakes: a position in the unit cube and four per-flake numbers. Seeded, so every visit looks the same. */
function flakes(count: number, seed: number): THREE.BufferGeometry {
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = random();
    positions[i * 3 + 1] = random();
    positions[i * 3 + 2] = random();
    seeds[i * 4] = 0.016 + random() * 0.011; // size, scene units
    seeds[i * 4 + 1] = 0.07 + random() * 0.06; // fall speed, units per second
    seeds[i * 4 + 2] = 0.02 + random() * 0.03; // sway width
    seeds[i * 4 + 3] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  return geometry;
}

function buildRig(maps: { photo: THREE.Texture; plate: THREE.Texture; matte: THREE.Texture }, flakeCount: number): Rig {
  const shared: Shared = {
    uCover: { value: new THREE.Vector2(1, 1) },
    uView: { value: new THREE.Vector2(1, 1) },
    uPixels: { value: 800 },
    uTime: { value: 0 },
    uWind: { value: 0 },
    uPage: { value: new THREE.Vector3(1, 1, 1) },
    uOverlay: { value: 0.3 },
    uLight: { value: 0 },
    uDensity: { value: 1 },
    uDark: { value: 0 },
    uSoftAt: { value: 12 },
  };
  const disposables: { dispose: () => void }[] = [maps.photo, maps.plate, maps.matte];
  const group = new THREE.Group();
  // Photo and plate are the same size (scripts/campus-depth.py).
  const image = maps.photo.image as { width: number; height: number };
  const texels = new THREE.Vector2(image.width, image.height);

  const layer = (
    order: number,
    geometry: THREE.BufferGeometry,
    map: THREE.Texture,
    depth: THREE.Vector4,
    kind: "GROUND" | "CUTOUT"
  ) => {
    const material = new THREE.ShaderMaterial({
      vertexShader: LAYER_VERTEX,
      fragmentShader: LAYER_FRAGMENT,
      defines: { [kind]: "" },
      uniforms: {
        uCover: shared.uCover,
        uTexels: { value: texels },
        uDepth: { value: depth },
        uMap: { value: map },
        uMatte: { value: maps.matte },
        uPage: shared.uPage,
        uOverlay: shared.uOverlay,
        uTime: shared.uTime,
        uLight: shared.uLight,
      },
      transparent: kind === "CUTOUT",
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = order;
    mesh.frustumCulled = false; // the shader places the vertices
    disposables.push(geometry, material);
    group.add(mesh);
  };

  const snow = (order: number, count: number, seed: number, near: number, far: number) => {
    const geometry = flakes(count, seed);
    const material = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERTEX,
      fragmentShader: SNOW_FRAGMENT,
      uniforms: {
        uView: shared.uView,
        uRange: { value: new THREE.Vector2(near, far) },
        uTime: shared.uTime,
        uWind: shared.uWind,
        uPixels: shared.uPixels,
        uDensity: shared.uDensity,
        uDark: shared.uDark,
        uSoftAt: shared.uSoftAt,
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const points = new THREE.Points(geometry, material);
    points.renderOrder = order;
    points.frustumCulled = false;
    disposables.push(geometry, material);
    group.add(points);
  };

  // Rows follow the lawn's depth, which curves towards the horizon. (The
  // photo itself is projected per pixel, so the mesh only shapes the parallax.)
  layer(0, grid(0, 1, 1, 96), maps.plate, new THREE.Vector4(LAWN_NEAR, FAR, HORIZON, 0), "GROUND");
  snow(1, Math.round(flakeCount * 0.7), 11, CEDAR + 0.3, FAR - 0.5);
  // The pine stands at the kerb (far depth at its foot) and its crown leans in.
  layer(2, grid(0.5, 1, 1, 24), maps.photo, new THREE.Vector4(FAR * 0.985, PINE_CROWN, KERB, 1), "CUTOUT");
  layer(3, grid(0, 0.5, 1, 1), maps.photo, new THREE.Vector4(CEDAR, CEDAR, 0, 1), "CUTOUT");
  snow(4, Math.round(flakeCount * 0.3), 29, 1.3, CEDAR - 0.2);

  return {
    group,
    shared,
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}

/** About as many flakes as the window can show: 280 on a phone, 900 on a large screen. */
function flakeCount(): number {
  return Math.round(Math.max(280, Math.min(900, (window.innerWidth * window.innerHeight) / 1300)));
}

/**
 * The page colour and how much of it the CSS lays over the photo, read from
 * the overlay element itself so the canvas and the CSS can never disagree.
 */
function readOverlay(): { rgb: [number, number, number]; alpha: number } {
  const fallback = { rgb: [1, 1, 1] as [number, number, number], alpha: 0.3 };
  const element = document.querySelector(".campus-backdrop__overlay");
  if (!element) return fallback;
  const value = getComputedStyle(element).backgroundColor;
  // "rgba(249, 245, 238, 0.3)" or "color(srgb 0.976 0.961 0.933 / 0.3)".
  const numbers = (value.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
  if (numbers.length < 3 || numbers.some(Number.isNaN)) return fallback;
  const scale = value.startsWith("color(") ? 1 : 255;
  return {
    rgb: [numbers[0] / scale, numbers[1] / scale, numbers[2] / scale],
    alpha: numbers.length > 3 ? numbers[3] : 1,
  };
}

type SceneProps = Omit<CampusSceneProps, "running"> & { onSlow: () => void };

function Scene({ variant, push, dark, appearance, onReady, onFail, onSlow }: SceneProps) {
  const gl = useThree((state) => state.gl);
  const rig = useRef<Rig | null>(null);
  const [group, setGroup] = useState<THREE.Group | null>(null);
  // Where the camera is heading; it eases there over about a second.
  const pushTarget = useRef(push);
  useEffect(() => {
    pushTarget.current = push;
  }, [push]);

  // The latest callbacks, without rebuilding the scene when the parent re-renders.
  const callbacks = useRef({ onReady, onFail, onSlow });
  useEffect(() => {
    callbacks.current = { onReady, onFail, onSlow };
  });

  // Build once the three images are in; free everything on unmount.
  useEffect(() => {
    let cancelled = false;
    let built: Rig | null = null;
    const loader = new THREE.TextureLoader();
    Promise.all([PHOTO, PLATE, MATTE].map((url) => loader.loadAsync(url)))
      .then(([photo, plate, matte]) => {
        if (cancelled) {
          for (const map of [photo, plate, matte]) map.dispose();
          return;
        }
        // Textures keep the default NoColorSpace: sampled as they are (sRGB in, sRGB out).
        const anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
        for (const map of [photo, plate, matte]) map.anisotropy = anisotropy;
        built = buildRig({ photo, plate, matte }, flakeCount());
        rig.current = built;
        setGroup(built.group);
      })
      .catch(() => {
        if (!cancelled) callbacks.current.onFail();
      });
    return () => {
      cancelled = true;
      rig.current = null;
      built?.dispose();
    };
  }, [gl]);

  // A lost WebGL context (driver reset, too many contexts): back to the 2D background.
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (event: Event) => {
      event.preventDefault();
      callbacks.current.onFail();
    };
    canvas.addEventListener("webglcontextlost", lost);
    return () => canvas.removeEventListener("webglcontextlost", lost);
  }, [gl]);

  // Theme or mode changed (or the scene was just built): take the page colour from CSS.
  useEffect(() => {
    const current = rig.current;
    if (!current || !group) return;
    const { rgb, alpha } = readOverlay();
    current.shared.uPage.value.set(rgb[0], rgb[1], rgb[2]);
    current.shared.uOverlay.value = alpha;
    current.shared.uDark.value = dark ? 1 : 0;
  }, [group, appearance, dark]);

  // Cursor (mouse only) and scroll: targets the camera eases towards.
  const input = useRef({ x: 0, y: 0, scroll: 0 });
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      input.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      input.current.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    const onScroll = () => {
      input.current.scroll = Math.min(1.2, window.scrollY / Math.max(1, window.innerHeight));
    };
    onScroll();
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const motion = useRef({
    time: 0,
    wind: 0,
    sway: LOOK[variant].sway,
    scroll: 0,
    // Starts at rest even when the page opens on sign-in, so the fade from the
    // static photo stays seamless; then the camera moves in.
    push: 0,
    announced: false,
    age: 0,
    frames: 0,
    total: 0,
    slow: 0,
    width: 0,
    height: 0,
    dpr: 0,
  });

  useFrame((state, delta) => {
    const current = rig.current;
    if (!current) return;
    const m = motion.current;
    const { shared } = current;
    const look = LOOK[variant];
    const dt = Math.min(delta, 0.1);
    const damp = THREE.MathUtils.damp;

    // The view changed size: fit the photo as CSS does (cover, zoom 1.05).
    const { width, height } = state.size;
    const dpr = state.viewport.dpr;
    if (width !== m.width || height !== m.height || dpr !== m.dpr) {
      m.width = width;
      m.height = height;
      m.dpr = dpr;
      const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
      const aspect = width / height;
      if (aspect > PHOTO_ASPECT) shared.uCover.value.set(t * aspect * ZOOM, (t * aspect * ZOOM) / PHOTO_ASPECT);
      else shared.uCover.value.set(t * ZOOM * PHOTO_ASPECT, t * ZOOM);
      shared.uView.value.set(t * aspect, t);
      shared.uPixels.value = (height * dpr) / 2 / t;
      shared.uSoftAt.value = 12 * dpr;
    }

    // Time, and a gusty wind (three summed sines) carried over time.
    m.time += dt;
    const gust = Math.sin(m.time * 0.11) + Math.sin(m.time * 0.37 + 1.7) * 0.44 + Math.sin(m.time * 0.93 + 0.4) * 0.16;
    m.wind += gust * 0.022 * dt;
    shared.uTime.value = m.time;
    shared.uWind.value = m.wind;
    // Moving between the landing page and sign-in eases from one look to the other.
    shared.uLight.value = damp(shared.uLight.value, look.light, 2, dt);
    shared.uDensity.value = damp(shared.uDensity.value, look.density, 2, dt);
    m.sway = damp(m.sway, look.sway, 2, dt);
    m.scroll = damp(m.scroll, input.current.scroll * look.scroll, 4, dt);
    m.push = damp(m.push, pushTarget.current, 1.8, dt);

    // Camera: right with the cursor, down and forward with the scroll, forward
    // into the campus on the way to sign-in, and a one-pixel sway of its own
    // (so the depth also shows without a mouse).
    const camera = state.camera;
    const idleX = Math.sin(m.time * 0.13) * 0.004;
    const idleY = Math.sin(m.time * 0.09 + 0.6) * 0.002;
    camera.position.x = damp(camera.position.x, input.current.x * m.sway + idleX, 2.4, dt);
    camera.position.y = damp(camera.position.y, -input.current.y * m.sway * 0.6 + idleY - m.scroll * 0.02, 2.4, dt);
    camera.position.z = -(m.scroll * 0.22 + m.push);

    if (!m.announced) {
      // This frame uploads the textures and compiles the shaders; fade in after it.
      m.announced = true;
      requestAnimationFrame(() => callbacks.current.onReady());
      return;
    }
    // Frames running long for a while: lower the pixel ratio, then give up.
    m.age += delta;
    if (m.age > 2 && delta < 0.25) {
      m.frames += 1;
      m.total += delta;
      if (m.frames >= 120) {
        const slow = m.total / m.frames > 0.022;
        m.frames = 0;
        m.total = 0;
        m.slow = slow ? m.slow + 1 : 0;
        if (m.slow === 1) callbacks.current.onSlow();
        if (m.slow >= 3) callbacks.current.onFail();
      }
    }
  });

  return group ? <primitive object={group} /> : null;
}

export default function CampusScene({ running, ...props }: CampusSceneProps) {
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio || 1, MAX_DPR));
  return (
    <Canvas
      // Draw only while running; a paused canvas keeps its last frame.
      frameloop={running ? "always" : "never"}
      dpr={dpr}
      // No tone mapping, no colour conversion: the shaders work in sRGB (see shaders.ts).
      flat
      linear
      gl={{
        antialias: false,
        alpha: false,
        depth: false,
        stencil: false,
        powerPreference: "default",
        failIfMajorPerformanceCaveat: true,
      }}
      camera={{ fov: FOV, near: 0.1, far: 60, position: [0, 0, 0], rotation: [0, 0, 0] }}
      style={{ pointerEvents: "none" }}
    >
      <Scene {...props} onSlow={() => setDpr(1)} />
    </Canvas>
  );
}
