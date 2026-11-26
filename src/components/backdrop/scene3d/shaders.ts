// GLSL for the 3D campus scene (landing and sign-in only).
//
// Colours stay in sRGB from start to end: the textures are sampled as they
// are and nothing is converted on output. So with the camera at rest the
// canvas shows exactly what the CSS background shows (photo + overlay of the
// page colour), and fading from one to the other cannot be seen.

/**
 * A photo layer. The grid's positions are photo coordinates (0…1, y up); each
 * vertex is pushed out along the camera's resting ray through that point of
 * the photo, as far as the layer's depth there. At rest every layer therefore
 * lands exactly where the photo is; when the camera moves, near parts shift
 * more than far ones (depth parallax) with no pixel ever displaced on its own.
 */
export const LAYER_VERTEX = /* glsl */ `
  uniform vec2 uCover;   // half-size of the photo at depth 1 (object-fit: cover, zoom 1.05)
  uniform vec4 uDepth;   // GROUND: (nearest, farthest, horizon v, -) · else (depth at v0, depth at v1, v0, v1)
  varying vec3 vRest;    // where this point of the layer is, seen from the resting camera

  void main() {
    vec2 uv = position.xy;
    #ifdef GROUND
      // A flat lawn seen by a camera: depth grows towards the horizon, then
      // everything behind the kerb (buildings, trees, sky) shares the far depth.
      float depth = min(uDepth.y, uDepth.x * uDepth.z / max(uDepth.z - uv.y, 0.0001));
    #else
      float depth = mix(uDepth.x, uDepth.y, smoothstep(uDepth.z, uDepth.w, uv.y));
    #endif
    vRest = vec3((uv * 2.0 - 1.0) * uCover, -1.0) * depth;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vRest, 1.0);
  }
`;

export const LAYER_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uMatte;
  uniform vec2 uCover;
  uniform vec2 uTexels;    // size of the photo in texels (1280 x 853)
  uniform vec3 uPage;      // the page colour, sRGB
  uniform float uOverlay;  // how much of it lies over the photo (the CSS --overlay)
  uniform float uTime;
  uniform float uLight;    // strength of the drifting overcast light (0 = the photo as it is)
  varying vec3 vRest;

  // The photo is shown larger than it is (1280 texels across a 1366 px or
  // wider window). The browser enlarges the static <img> with a bicubic
  // filter; the GPU's own bilinear filter is visibly softer (measured: about
  // 70 % of the edge contrast). So the scene enlarges it the same way:
  // Catmull-Rom, as nine bilinear fetches (the 16 texels, pairwise).
  vec3 photo(vec2 uv, float texelsPerPixel) {
    // Shown smaller than it is (a small window): the mipmaps are the right filter.
    if (texelsPerPixel > 1.0) return textureLod(uMap, uv, log2(texelsPerPixel)).rgb;
    vec2 at = uv * uTexels;
    vec2 centre = floor(at - 0.5) + 0.5;
    vec2 f = at - centre;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
    vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
    vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
    vec2 w3 = f * f * (-0.5 + 0.5 * f);
    vec2 w12 = w1 + w2;
    vec2 t0 = (centre - 1.0) / uTexels;
    vec2 t12 = (centre + w2 / w12) / uTexels;
    vec2 t3 = (centre + 2.0) / uTexels;
    vec3 rgb =
      textureLod(uMap, vec2(t0.x, t0.y), 0.0).rgb * (w0.x * w0.y) +
      textureLod(uMap, vec2(t12.x, t0.y), 0.0).rgb * (w12.x * w0.y) +
      textureLod(uMap, vec2(t3.x, t0.y), 0.0).rgb * (w3.x * w0.y) +
      textureLod(uMap, vec2(t0.x, t12.y), 0.0).rgb * (w0.x * w12.y) +
      textureLod(uMap, vec2(t12.x, t12.y), 0.0).rgb * (w12.x * w12.y) +
      textureLod(uMap, vec2(t3.x, t12.y), 0.0).rgb * (w3.x * w12.y) +
      textureLod(uMap, vec2(t0.x, t3.y), 0.0).rgb * (w0.x * w3.y) +
      textureLod(uMap, vec2(t12.x, t3.y), 0.0).rgb * (w12.x * w3.y) +
      textureLod(uMap, vec2(t3.x, t3.y), 0.0).rgb * (w3.x * w3.y);
    return clamp(rgb, 0.0, 1.0);
  }

  void main() {
    // The photo is projected from the resting camera onto the layer: every
    // pixel takes the colour the photo has along its resting line of sight.
    // Exact whatever the mesh (interpolating texture coordinates across a
    // tilted triangle is not, and showed as small waves in the pine).
    vec2 vUv = vRest.xy / (-vRest.z * uCover) * 0.5 + 0.5;
    vec2 rate = fwidth(vUv) * uTexels;
    float texelsPerPixel = max(rate.x, rate.y);
    #ifdef CUTOUT
      float alpha = textureLod(uMatte, vUv, 0.0).r;
      if (alpha < 0.004) discard; // outside the tree: nothing to draw, nothing to fetch
    #else
      float alpha = 1.0;
    #endif
    vec3 rgb = photo(vUv, texelsPerPixel);
    // Overcast light: one broad, slow brightening that drifts across the campus,
    // as when thin cloud moves. Same on every layer, so no seam appears.
    float drift = sin(vUv.x * 2.4 + uTime * 0.07) * sin(vUv.y * 1.7 - uTime * 0.045 + 1.3);
    rgb *= 1.0 + uLight * drift;
    gl_FragColor = vec4(mix(rgb, uPage, uOverlay), alpha);
  }
`;

/**
 * Snow: points spread through the view between two depths. Fall, wind and
 * sway are in world units, so far flakes cross the screen slowly and near
 * ones quickly, and they shift with the camera like everything else.
 */
export const SNOW_VERTEX = /* glsl */ `
  attribute vec4 aSeed;      // size, fall speed, sway width, a random number 0…1
  uniform vec2 uView;        // half-size of the view at depth 1
  uniform vec2 uRange;       // nearest and farthest depth of this group
  uniform float uTime;
  uniform float uWind;       // how far the wind has carried the snow so far
  uniform float uPixels;     // canvas pixels per world unit at depth 1
  uniform float uDensity;    // 1 = every flake, less = the same snowfall, thinner
  varying float vAlpha;
  varying float vSize;

  void main() {
    float depth = mix(uRange.x, uRange.y, position.z);
    float sway = sin(uTime * (0.35 + aSeed.w * 0.6) + aSeed.w * 6.2832) * aSeed.z;
    vec2 p = position.xy * 2.0 - 1.0;
    p.x += (uWind * (0.45 + 0.55 * aSeed.w) + sway) / (depth * uView.x);
    p.y -= uTime * aSeed.y / (depth * uView.y);
    // Wrap inside a box a little larger than the view (room for the camera to move).
    p = (mod(p + 1.0, 2.0) - 1.0) * 1.2;

    vec4 mv = modelViewMatrix * vec4(vec3(p * uView, -1.0) * depth, 1.0);
    float size = aSeed.x * uPixels / max(-mv.z, 0.05);
    float shown = 1.0 - smoothstep(uDensity - 0.06, uDensity, aSeed.w);
    // Far flakes are small and faint; a flake about to pass the camera fades out.
    vAlpha = shown * mix(0.55, 0.96, smoothstep(1.5, 6.0, size)) * smoothstep(0.3, 0.8, -mv.z);
    vSize = size;
    gl_PointSize = clamp(size, 1.5, 26.0);
    gl_Position = vAlpha < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
  }
`;

export const SNOW_FRAGMENT = /* glsl */ `
  uniform float uDark;       // 0 = light mode (white core, faint slate rim), 1 = dark mode (core in a soft glow)
  uniform float uSoftAt;     // flakes larger than this many pixels are out of focus
  varying float vAlpha;
  varying float vSize;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;

    // Light mode: the rim keeps a white flake readable on white snow and grey sky.
    vec3 slate = vec3(0.235, 0.29, 0.376);
    float rim = smoothstep(0.36, 0.47, d);
    vec3 lightRgb = mix(vec3(1.0), slate, rim);
    float lightA = mix(0.98, 0.55, rim);
    lightA = mix(lightA, 0.14, smoothstep(0.47, 0.66, d));
    lightA = mix(lightA, 0.0, smoothstep(0.66, 1.0, d));

    // Dark mode: a bright core in a soft glow.
    float glow = smoothstep(0.32, 0.5, d);
    vec3 darkRgb = mix(vec3(1.0), vec3(0.92, 0.95, 1.0), glow);
    float darkA = mix(1.0, 0.45, glow);
    darkA = mix(darkA, 0.0, smoothstep(0.5, 1.0, d));

    vec3 rgb = mix(lightRgb, darkRgb, uDark);
    float a = mix(lightA, darkA, uDark);

    // A flake of a few pixels has no room for a rim: a plain soft dot.
    float small = 1.0 - smoothstep(2.5, 6.0, vSize);
    rgb = mix(rgb, mix(vec3(0.93, 0.95, 0.98), vec3(1.0), uDark), small);
    a = mix(a, 1.0 - d * d * 0.7, small);

    // Very near flakes are out of focus: softer and lighter.
    float soft = smoothstep(uSoftAt, uSoftAt * 2.0, vSize);
    rgb = mix(rgb, vec3(1.0), soft * 0.6);
    a = mix(a, (1.0 - d * d) * 0.6, soft);

    gl_FragColor = vec4(rgb, a * vAlpha);
  }
`;
