import { covers } from "@herpages/design-tokens";
import type { MarbleDrop } from "./drops";
import { GLASS_IN_INK, inksOf, marbling, type MarbleChapter } from "./inks";
import { FRAGMENT, MOST_GLASS, MOST_INK_DROPS, MOST_STROKES, VERTEX } from "./shader";

/** A pane of glass over the ink, in points from the top left. */
export interface MarbleGlass { x: number; y: number; width: number; height: number; radius: number }

export interface Marble {
  /** On a large screen the pattern may be enlarged, so it stays a pattern and not a texture. */
  resize(width: number, height: number, enlarge?: number): void;
  /** Changes the paper. With a point, the new one spreads out from there. */
  paper(chapter: MarbleChapter, night: boolean, from?: { x: number; y: number }): void;
  drops(drops: readonly MarbleDrop[]): void;
  glass(panes: readonly MarbleGlass[]): void;
  /** Her finger on the ink. It pulls the pattern along and lets go of it slowly. */
  comb(from: { x: number; y: number }, to: { x: number; y: number }): void;
  /** Lets the ink move for a while, then come to rest. */
  stir(): void;
  /** Draws one picture. False once nothing is moving, so the caller can stop asking. */
  draw(now: number): boolean;
  /** With reduced motion every change is simply there. */
  still(still: boolean): void;
  destroy(): void;
}

/** Something asked for between two pictures begins with the next one. */
const NEXT = Infinity;
/** One unit in the shader is this many points. */
const POINTS = 100;
/** Where the clock stands in the still pictures, so the moving one starts from the same place. */
const START = 4;
/** Movement that starts by itself has to end by itself within five seconds (WCAG 2.2.2). */
const MOVING = 3000, SETTLING = 1800;
/** A device that needs this many milliseconds for a picture, three times running, gets still paper instead of a stutter. */
const TOO_SLOW = 100;
const WASH = 1500, STROKE_HOLDS = 900, STROKE_FADES = 2600;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const settle = (part: number) => 1 - (1 - part) ** 3;
/** A drop lands, spreads a little too far, and draws back. */
const land = (seconds: number) => (seconds <= 0 ? 0 : seconds > 1.4 ? 1 : 1 - Math.exp(-6 * seconds) * Math.cos(8 * seconds));

const UNIFORMS = ["uSize", "uScale", "uTime", "uInk[0]", "uPattern", "uSeed", "uNextInk[0]", "uNextPattern", "uNextSeed", "uWash", "uDrop[0]", "uDrops", "uStroke[0]", "uPull[0]", "uStrokes", "uGlass[0]", "uRound[0]", "uGlasses", "uTint", "uNextTint"] as const;

/**
 * Paints the paper with a WebGL 2 context. Returns null where that is not possible,
 * and the caller keeps showing the still picture.
 */
export function createMarble(gl: WebGL2RenderingContext): Marble | null {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  // One triangle larger than the screen.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "aCorner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

  let still = false, quick = false, pictures = 0;
  let unit = POINTS;
  let width = 1, height = 1, time = START, last = 0, stirred = NEXT;
  let current: { chapter: MarbleChapter; night: boolean } | null = null;
  let wash: { chapter: MarbleChapter; night: boolean; x: number; y: number; reach: number; since: number } | null = null;
  let ink: { drop: MarbleDrop; since: number; wait: number }[] = [];
  let panes: readonly MarbleGlass[] = [];
  let strokes: { x: number; y: number; dx: number; dy: number; length: number; since: number }[] = [];

  /** Reading a dot back waits until the picture is really finished. */
  const timed = () => {
    const dot = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
    const before = performance.now();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
    return performance.now() - before;
  };

  /** Whatever was on its way is there. */
  const arrive = () => {
    for (const one of ink) one.since = -Infinity;
    strokes = [];
    if (wash) show((current = wash), false);
    wash = null;
  };

  const show = ({ chapter, night }: { chapter: MarbleChapter; night: boolean }, next: boolean) => {
    const { pattern, seed } = marbling[chapter];
    const tint = rgb(night ? covers[chapter].nightCover : covers[chapter].cover);
    gl.uniform3fv(at[next ? "uNextInk[0]" : "uInk[0]"], new Float32Array(inksOf(chapter, night).flatMap(rgb)));
    gl.uniform1i(at[next ? "uNextPattern" : "uPattern"], pattern);
    gl.uniform1f(at[next ? "uNextSeed" : "uSeed"], seed);
    if (next) gl.uniform3f(at.uNextTint, tint[0]!, tint[1]!, tint[2]!);
    else gl.uniform4f(at.uTint, tint[0]!, tint[1]!, tint[2]!, GLASS_IN_INK);
  };

  return {
    resize(w, h, enlarge = 1) {
      unit = POINTS * enlarge;
      width = Math.max(1, w);
      height = Math.max(1, h);
    },
    paper(chapter, night, from) {
      if (wash) show((current = wash), false);
      wash = null;
      if (current?.chapter === chapter && current.night === night) return;
      if (!current || !from || still) return show((current = { chapter, night }), false);
      const reach = Math.hypot(Math.max(from.x, width - from.x), Math.max(from.y, height - from.y)) / unit;
      wash = { chapter, night, x: from.x / unit, y: from.y / unit, reach: reach * 1.05, since: NEXT };
      show(wash, true);
      stirred = NEXT;
    },
    drops(drops) {
      const before = new Map(ink.map((one) => [one.drop.id, one.since]));
      const fresh = drops.filter((drop) => !before.has(drop.id));
      // A whole book's drops fall one after another, a new Page's on its own.
      ink = drops.slice(-MOST_INK_DROPS).map((drop) => ({ drop, since: before.get(drop.id) ?? (still ? -Infinity : NEXT), wait: fresh.indexOf(drop) * 90 }));
      if (ink.some((one) => one.since === NEXT)) stirred = NEXT;
    },
    glass(next) {
      panes = next.slice(0, MOST_GLASS);
    },
    comb(from, to) {
      const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy);
      if (still || !(length >= 1)) return;
      strokes = [...strokes, { x: to.x / unit, y: to.y / unit, dx: dx / length, dy: dy / length, length: Math.min(length / unit, 1.2), since: NEXT }].slice(-MOST_STROKES);
      stirred = NEXT;
    },
    stir() {
      stirred = NEXT;
    },
    draw(now) {
      const step = last === 0 ? 0 : Math.min(now - last, 100);
      last = now;
      if (stirred === NEXT) stirred = now;
      if (wash?.since === NEXT) wash.since = now;
      for (const one of ink) if (one.since === NEXT) one.since = now + one.wait;
      for (const one of strokes) if (one.since === NEXT) one.since = now;
      const quiet = now - stirred;
      const pace = still ? 0 : quiet < MOVING ? 1 : Math.max(0, 1 - (quiet - MOVING) / SETTLING);
      time += (step / 1000) * pace;

      if (wash && now - wash.since >= WASH) {
        show((current = wash), false);
        wash = null;
      }
      strokes = strokes.filter((one) => now - one.since < STROKE_HOLDS + STROKE_FADES);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform2f(at.uSize, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(at.uScale, (gl.drawingBufferWidth / width) * unit);
      gl.uniform1f(at.uTime, time);
      gl.uniform3f(at.uWash, wash?.x ?? 0, wash?.y ?? 0, wash ? settle((now - wash.since) / WASH) * wash.reach : 0);
      if (ink.length > 0) gl.uniform4fv(at["uDrop[0]"], new Float32Array(ink.flatMap(({ drop, since }, i) => [drop.x / unit + 0.05 * Math.sin(time * 0.5 + i), drop.y / unit + 0.05 * Math.cos(time * 0.4 + i * 2), (drop.radius / unit) * land((now - since) / 1000), drop.ink + (drop.bright ? 8 : 0)])));
      gl.uniform1i(at.uDrops, ink.length);
      if (strokes.length > 0) {
        gl.uniform4fv(at["uStroke[0]"], new Float32Array(strokes.flatMap((one) => [one.x, one.y, one.dx, one.dy])));
        gl.uniform2fv(at["uPull[0]"], new Float32Array(strokes.flatMap((one) => {
          const age = now - one.since, fade = Math.max(0, age - STROKE_HOLDS) / STROKE_FADES;
          return [one.length * 0.8 * (1 - Math.exp(-age / 70)) * (1 - fade) ** 2, one.length];
        })));
      }
      gl.uniform1i(at.uStrokes, strokes.length);
      if (panes.length > 0) {
        gl.uniform4fv(at["uGlass[0]"], new Float32Array(panes.flatMap((one) => [one.x, one.y, one.width, one.height].map((n) => n / unit))));
        gl.uniform1fv(at["uRound[0]"], new Float32Array(panes.map((one) => Math.min(one.radius, one.height / 2, one.width / 2) / unit)));
      }
      gl.uniform1i(at.uGlasses, panes.length);
      // The first pictures also pay for starting up, and one slow one may only mean a busy moment.
      pictures++;
      const trying = !still && !quick && pictures > 2;
      if (trying && timed() <= TOO_SLOW) quick = true;
      else if (trying && pictures >= 5) {
        still = true;
        arrive();
        return true;
      } else if (!trying) gl.drawArrays(gl.TRIANGLES, 0, 3);
      return !still && (pace > 0 || wash !== null || strokes.length > 0 || ink.some((one) => now - one.since < 1500));
    },
    still(next) {
      still = next;
      if (still) arrive();
    },
    destroy() {
      gl.deleteProgram(program);
    },
  };
}
