"use client";

// 3D snowfall for the page background on the landing and sign-in pages only
// (never in the app, which gets the 2D snow in snow-2d.ts). Loaded on demand
// by campus-backdrop.tsx. The photo itself is a sharp HTML image below this
// transparent canvas; the scene draws only snowflakes, as GPU points falling
// through real depth in front of the photo, pushed by a smooth noise wind.
// The camera follows the cursor a little, so near flakes slide more than far
// ones (parallax). All flake motion is computed in the vertex shader.
//
// Uniforms are created once and afterwards only changed through the material
// ref (in effects and the render loop), never during render.

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

export type SnowVariant = "landing" | "signin";

type Props = {
  variant: SnowVariant;
  dark: boolean;
  /** Draw frames continuously while true; otherwise redraw only on resize. */
  active: boolean;
  onReady: () => void;
  onFail: (reason: string) => void;
  /** The scene unmounted (the next one must compile again before it shows). */
  onGone: () => void;
};

const snowVertex = /* glsl */ `
  uniform float uTime;
  uniform float uHeight;
  uniform float uSize;
  uniform float uPixelRatio;
  attribute vec4 aSeed; // x: speed, y: phase, z: size, w: sway
  varying float vAlpha;

  // Smooth value noise, for a wind that gusts instead of looping visibly.
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
                   mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                   mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }

  void main() {
    vec3 p = position;
    float t = uTime * aSeed.x;
    p.y = mod(p.y - t + uHeight * 0.5, uHeight) - uHeight * 0.5;
    float gust = noise(vec3(p.x * 0.15, p.y * 0.2, uTime * 0.12)) - 0.35;
    p.x += gust * 1.6 + sin(uTime * 0.6 + aSeed.y) * aSeed.w;
    p.z += cos(uTime * 0.45 + aSeed.y) * aSeed.w * 0.5;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * aSeed.z * uPixelRatio * (6.0 / -mv.z);
    // Fade out at the top and bottom of the box and very close to the lens.
    float edge = 1.0 - smoothstep(0.42, 0.5, abs(p.y / uHeight));
    vAlpha = edge * smoothstep(0.4, 1.4, -mv.z);
  }
`;

// A white flake with a faint cool rim, so it reads on bright snow too.
const snowFragment = /* glsl */ `
  precision mediump float;
  uniform float uRim;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = 1.0 - smoothstep(0.12, 0.42, d);
    float body = 1.0 - smoothstep(0.3, 0.5, d);
    float a = max(core, body * uRim) * vAlpha * 0.9;
    if (a < 0.01) discard;
    vec3 color = mix(vec3(0.62, 0.68, 0.78), vec3(1.0), core);
    gl_FragColor = vec4(color * a, a); // premultiplied
  }
`;

const SNOW_HEIGHT = 9;

/** Sets a uniform's value (outside React, so the compiler does not track it). */
function setUniform(uniforms: Record<string, THREE.IUniform>, name: string, value: unknown) {
  uniforms[name].value = value;
}

function Snow({ count, dark, onReady }: { count: number; dark: boolean; onReady: () => void }) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const dpr = useThree((state) => state.viewport.dpr);
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const geometry = useMemo(() => {
    // Deterministic layout, so every visit looks the same.
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      positions.set([(rand() - 0.5) * 14, (rand() - 0.5) * SNOW_HEIGHT, rand() * 6 - 2.5], i * 3);
      seeds.set([0.35 + rand() * 0.5, rand() * 6.28, 0.5 + rand() * rand() * 1.6, 0.1 + rand() * 0.3], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    return g;
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const initial = useMemo(
    () => ({
      uTime: { value: 0 },
      uHeight: { value: SNOW_HEIGHT },
      uSize: { value: 4 },
      uPixelRatio: { value: 1 },
      uRim: { value: 0.35 },
    }),
    []
  );

  useEffect(() => {
    const uniforms = material.current?.uniforms;
    if (!uniforms) return;
    setUniform(uniforms, "uPixelRatio", dpr);
    // The rim is what makes a flake visible on bright snow; at night the
    // white core is enough.
    setUniform(uniforms, "uRim", dark ? 0.15 : 0.35);
  }, [dpr, dark]);

  // Compile in its own task, then show: no long task on the first frame.
  useEffect(() => {
    const id = setTimeout(() => {
      gl.compile(scene, camera);
      setTimeout(onReady, 0);
    }, 0);
    return () => clearTimeout(id);
  }, [gl, scene, camera, onReady]);

  useFrame((_, delta) => {
    const uniforms = material.current?.uniforms;
    if (uniforms) setUniform(uniforms, "uTime", uniforms.uTime.value + Math.min(delta, 0.1));
  });

  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={material}
        uniforms={initial}
        vertexShader={snowVertex}
        fragmentShader={snowFragment}
        transparent
        premultipliedAlpha
        depthWrite={false}
      />
    </points>
  );
}

/** The camera eases towards the cursor, a little: near flakes move more than far ones. */
function CameraParallax({ amount }: { amount: number }) {
  const target = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      target.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      target.current.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);
  useFrame((state, delta) => {
    const ease = 1 - Math.exp(-delta * 2.2); // frame-rate independent damping
    const camera = state.camera;
    camera.position.x += (target.current.x * amount - camera.position.x) * ease;
    camera.position.y += (-target.current.y * amount * 0.6 - camera.position.y) * ease;
    camera.lookAt(0, 0, 0);
  });
  return null;
}

/**
 * Lowers the resolution, then gives up (the background then uses the light
 * 2D snow, see campus-backdrop.tsx), if frames
 * stay slow. Two-second windows after a warm-up second; two slow windows in a
 * row make one step. Under 12 fps the browser is throttling the page (window
 * covered, power saving), not struggling with the scene: ignored.
 */
function FrameGuard({ onSlow }: { onSlow: (level: number) => void }) {
  const stats = useRef({ time: 0, frames: 0, warm: 0, slow: 0, level: 0 });
  useFrame((_, delta) => {
    const s = stats.current;
    s.warm += delta;
    if (s.warm < 1) return;
    s.time += delta;
    s.frames += 1;
    if (s.time < 2) return;
    const fps = s.frames / s.time;
    s.time = 0;
    s.frames = 0;
    if (fps < 12) return;
    s.slow = fps < 40 ? s.slow + 1 : 0;
    if (s.slow >= 2) {
      s.slow = 0;
      onSlow(++s.level);
    }
  });
  return null;
}

/** One redraw when the size changes while paused, so a resize never leaves a cleared canvas. */
function Redraw() {
  const invalidate = useThree((state) => state.invalidate);
  const size = useThree((state) => state.size);
  useEffect(() => {
    invalidate();
  }, [invalidate, size]);
  return null;
}

export default function SnowScene({ variant, dark, active, onReady, onFail, onGone }: Props) {
  const [ready, setReady] = useState(false);
  const [flakes] = useState(() => {
    const small = window.innerWidth < 640;
    return variant === "landing" ? (small ? 450 : 1000) : small ? 220 : 450;
  });
  const [maxDpr, setMaxDpr] = useState(1.5);
  const markReady = useCallback(() => {
    setReady(true);
    onReady();
  }, [onReady]);
  // R3F's own teardown forces a context loss: that one is not a failure.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onGone();
    };
  }, [onGone]);

  return (
    <Canvas
      dpr={[1, maxDpr]}
      frameloop={active && ready ? "always" : ready ? "demand" : "never"}
      camera={{ position: [0, 0, 6], fov: 45, near: 0.1, far: 30 }}
      gl={{ antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: "default", stencil: false, depth: false }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.domElement.addEventListener("webglcontextlost", (event) => {
          event.preventDefault();
          if (mounted.current) onFail("context-lost");
        });
      }}
      aria-hidden
      tabIndex={-1}
      style={{ position: "absolute", inset: 0 }}
    >
      <Snow
        count={flakes}
        dark={dark}
        onReady={markReady}
      />
      <CameraParallax amount={variant === "landing" ? 0.35 : 0.2} />
      <Redraw />
      <FrameGuard onSlow={(level) => (level === 1 ? setMaxDpr(1) : onFail("slow"))} />
    </Canvas>
  );
}
