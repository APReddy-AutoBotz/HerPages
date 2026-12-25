export const MOST_INK_DROPS = 16;
export const MOST_STROKES = 10;
export const MOST_GLASS = 4;

export const VERTEX = `#version 300 es
in vec2 aCorner;
void main() { gl_Position = vec4(aCorner, 0.0, 1.0); }`;

/**
 * Marbled paper, worked out for every dot on its own. Each thing done to the ink on
 * the bath moves the ink already there without mixing it, so the picture is read
 * backwards: undo the last stroke, then the one before, and see which ink lay there.
 * The drop and comb formulas are the well-known ones from "Mathematical Marbling"
 * (Lu, Jaffer, Jin, Zhao and Mao, 2012), written here from the mathematics.
 */
export const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uScale;
uniform float uTime;
uniform vec3 uInk[6];
uniform int uPattern;
uniform float uSeed;
uniform vec3 uNextInk[6];
uniform int uNextPattern;
uniform float uNextSeed;
uniform vec3 uWash;
uniform vec4 uDrop[${MOST_INK_DROPS}];
uniform int uDrops;
uniform vec4 uStroke[${MOST_STROKES}];
uniform vec2 uPull[${MOST_STROKES}];
uniform int uStrokes;
uniform vec4 uGlass[${MOST_GLASS}];
uniform float uRound[${MOST_GLASS}];
uniform int uGlasses;
uniform vec4 uTint;
uniform vec3 uNextTint;
out vec4 color;

bool next;

vec3 ink(int i) { return next ? uNextInk[i] : uInk[i]; }
float uneven(float n) { return fract(sin(n * 127.1 + (next ? uNextSeed : uSeed) * 13.7) * 43758.5453); }

vec2 sway(vec2 p, float reach, float size, float t) {
  float seed = next ? uNextSeed : uSeed;
  return p + reach * vec2(sin(p.y * size + t + seed), sin(p.x * size * 0.83 - t * 0.8 + seed * 2.0));
}
vec2 comb(vec2 p, vec2 along, float gap, float pull, float grip) {
  float tooth = abs(fract(dot(p, vec2(-along.y, along.x)) / gap) - 0.5);
  return p - along * pull * exp(-(0.5 - tooth) * grip);
}
vec2 combBothWays(vec2 p, vec2 along, float gap, float pull, float grip) {
  float d = dot(p, vec2(-along.y, along.x)) / gap;
  float f = fract(d);
  float way = mod(floor(d), 2.0) < 0.5 ? 1.0 : -1.0;
  return p - along * pull * way * (exp(-f * grip) - exp(-(1.0 - f) * grip));
}

vec3 paper(vec2 p, float melt) {
  float t = uTime;
  int pattern = next ? uNextPattern : uPattern;
  float v;
  p = sway(p, 0.10, 1.3, t * 0.45);
  if (pattern == 0) { p = sway(p, 0.42, 0.9, t * 0.2); p = sway(p, 0.22, 2.3, -t * 0.3); v = length(p - vec2(1.2, 1.4)) * 2.3; }
  else if (pattern == 1) { p = combBothWays(p, vec2(0.0, 1.0), 0.62, 0.9, 3.2); v = p.y * 3.0; }
  else if (pattern == 2) { p = combBothWays(p, vec2(0.0, 1.0), 0.9, 0.7, 2.6); p = comb(p, vec2(1.0, 0.0), 0.5, 0.42, 3.4); p.x += 0.16 * sin(p.y * 5.0 + t * 0.3); v = p.y * 3.1; }
  else if (pattern == 3) { p = sway(p, 0.5, 1.1, t * 0.22); p = comb(p, normalize(vec2(1.0, 0.35)), 0.8, 0.8, 2.4); v = p.x * 1.6 + p.y * 2.0; }
  else if (pattern == 4) { p.y += 0.32 * sin(p.x * 1.9 + t * 0.35) + 0.12 * sin(p.x * 4.3 - t * 0.3); p = comb(p, vec2(1.0, 0.0), 1.3, 0.5, 2.0); v = p.y * 3.4; }
  else if (pattern == 5) { p = combBothWays(p, normalize(vec2(0.25, 1.0)), 0.42, 0.62, 2.8); v = p.y * 2.8 + p.x * 0.7; }
  else if (pattern == 6) { p = combBothWays(p, vec2(0.0, 1.0), 1.1, 0.8, 2.0); p = comb(p, vec2(0.0, 1.0), 0.24, 0.5, 3.0); v = p.y * 3.2; }
  else { p = sway(p, 0.62, 0.8, t * 0.16); p = sway(p, 0.3, 1.9, t * 0.25); p = combBothWays(p, normalize(vec2(1.0, 0.2)), 1.4, 0.7, 2.0); v = length(p - vec2(3.2, -0.6)) * 2.0; }
  // Two inks to a band, a broad one and a thin one, and a hair of the lightest between.
  float band = floor(v), f = v - band, soft = min(fwidth(v), 0.5) + melt * 0.55;
  float cut = 0.55 + 0.38 * uneven(band);
  vec3 broad = ink(int(mod(band, 4.0)));
  vec3 thin = ink(int(mod(band * 3.0 + 1.0 + floor(uneven(band + 9.0) * 2.0), 5.0)));
  vec3 c = mix(broad, thin, smoothstep(cut - soft, cut + soft, f));
  c = mix(c, ink(int(mod(band + 1.0, 4.0))), smoothstep(1.0 - soft, 1.0, f) * 0.5);
  float hair = max(smoothstep(0.035 + soft, 0.035, abs(f - cut)), smoothstep(0.02 + soft, 0.02, min(f, 1.0 - f)) * step(0.5, uneven(band + 3.0)));
  return mix(c, ink(5), hair * 0.85 * (1.0 - melt));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uScale;

  // Glass lies over the bath: its rim bends what is under it and its middle melts it.
  float melt = 0.0, shine = 0.0, shade = 0.0;
  for (int i = 0; i < uGlasses; i++) {
    vec2 half_ = uGlass[i].zw * 0.5, q = p - uGlass[i].xy - half_;
    vec2 e = abs(q) - half_ + uRound[i];
    float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - uRound[i];
    if (d < 0.0) {
      vec2 out_ = e.x < 0.0 && e.y < 0.0 ? (e.x > e.y ? vec2(sign(q.x), 0.0) : vec2(0.0, sign(q.y))) : normalize(max(e, vec2(0.0001))) * sign(q);
      float rim = clamp(1.0 + d / 0.16, 0.0, 1.0);
      float lit = dot(out_, vec2(-0.447, -0.894));
      p -= out_ * rim * rim * 0.34;
      melt = 1.0 - 0.9 * rim * rim;
      shine = smoothstep(-0.024, -0.008, d) * (0.35 + 0.65 * abs(lit)) + rim * rim * 0.1 * max(lit, 0.0);
    } else {
      shade = max(shade, exp(-d * 7.0) * 0.24 * smoothstep(-0.3, 0.3, q.y / half_.y + 0.4));
    }
  }
  vec2 seen = p;

  // Her finger is the newest comb.
  for (int i = uStrokes - 1; i >= 0; i--) {
    vec2 way = uStroke[i].zw, q = p - uStroke[i].xy;
    float along = dot(q, way), aside = abs(dot(q, vec2(-way.y, way.x)));
    p -= way * uPull[i].x * exp(-aside * 3.6) * smoothstep(-uPull[i].y - 0.5, 0.0, along) * (1.0 - smoothstep(0.0, 0.9, along));
  }

  // A new chapter is one great drop that pushes the old paper off the bath.
  next = false;
  if (uWash.z > 0.0) {
    vec2 q = p - uWash.xy; float d = length(q);
    if (d < uWash.z) next = true;
    else p = uWash.xy + q * sqrt(max(0.0, 1.0 - uWash.z * uWash.z / (d * d)));
  }

  // Each Page is a drop. The ink around it makes room.
  int hit = -1; float edge = 0.0;
  for (int i = uDrops - 1; i >= 0; i--) {
    vec2 q = p - uDrop[i].xy; float r = uDrop[i].z * uDrop[i].z, d = dot(q, q);
    if (d < r) { hit = i; edge = sqrt(d / r); p = uDrop[i].xy; break; }
    p = uDrop[i].xy + q * sqrt(1.0 - r / d);
  }

  vec3 c;
  if (hit >= 0 && melt < 0.02) {
    bool bright = uDrop[hit].w > 7.5;
    float rings = bright ? 3.6 : 2.6, ring = edge * rings, f = fract(ring), n = floor(ring), soft = min(fwidth(ring) * 1.2, 0.3);
    vec3 own = bright ? (mod(n, 2.0) < 0.5 ? ink(4) : ink(5)) : ink(int(mod(uDrop[hit].w + n * 2.0, 6.0)));
    c = mix(own, ink(5), smoothstep(soft, 0.0, min(f, 1.0 - f) - 0.03) * 0.8);
  } else {
    c = paper(p, melt);
    // Under glass a drop is only a glow of its colour.
    if (hit >= 0) { int own = int(mod(uDrop[hit].w, 8.0)); c = mix(ink(own), c, smoothstep(0.1, 1.0, edge)); }
  }

  // While a chapter changes, the words already have their new colour. The glass follows them at once, ahead of the paper.
  bool behind = uWash.z > 0.0 && !next;
  c = mix(c, uWash.z > 0.0 ? uNextTint : uTint.rgb, (behind ? 0.94 : uTint.a) * smoothstep(0.0, 0.3, melt));
  c = mix(c * (1.0 - shade), vec3(1.0), clamp(shine, 0.0, 1.0) * 0.75);
  // The tooth of the paper, and a little more light at the top.
  float grain = fract(sin(dot(floor(gl_FragCoord.xy / uScale * 70.0), vec2(12.9898, 78.233))) * 43758.5453);
  c += (grain - 0.5) * 0.03 * (1.0 - melt);
  color = vec4(c, 1.0);
}`;
