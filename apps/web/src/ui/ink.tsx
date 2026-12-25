"use client";

import { createMarble, type MarbleChapter, type MarbleDrop } from "@herpages/marble";
import { useEffect, useRef } from "react";

/**
 * The marbled front of the book, painted in the visitor's own browser. The chosen
 * chapter spreads out from its tab, a pointer combs the ink and a press drops more.
 * Without a script, without WebGL or with reduced motion the still paper stays.
 */
export function Ink() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, cover = canvas?.parentElement;
    const gl = canvas?.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    const marble = gl && createMarble(gl);
    if (!canvas || !cover || !marble) return;
    const dark = matchMedia("(prefers-color-scheme: dark)"), calm = matchMedia("(prefers-reduced-motion: reduce)");
    let asked = 0, drawn = 0, seen = true, more = true, last: { x: number; y: number } | null = null;
    let drops: MarbleDrop[] = [];

    const tick = (now: number) => {
      asked = 0;
      if (now - drawn >= 30) {
        drawn = now;
        more = marble.draw(now);
        cover.dataset.ink = "moving";
      }
      if (more && seen) asked = requestAnimationFrame(tick);
    };
    const kick = () => {
      more = true;
      if (!asked && seen) asked = requestAnimationFrame(tick);
    };
    const at = (event: { clientX: number; clientY: number }) => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const paper = (from?: { x: number; y: number }) => {
      const open = cover.querySelector<HTMLInputElement>("input[name=chapter]:checked")?.value ?? "plain";
      marble.still(calm.matches);
      marble.paper(open as MarbleChapter, dark.matches, from);
      kick();
    };
    const measure = () => {
      const box = cover.getBoundingClientRect(), fine = Math.min(devicePixelRatio, 1.5);
      canvas.width = Math.round(box.width * fine);
      canvas.height = Math.round(box.height * fine);
      marble.resize(box.width, box.height, Math.min(1.8, Math.max(1, box.width / 760)));
      marble.glass([...cover.querySelectorAll<HTMLElement>(".glass")].map((pane) => {
        const { left, top, width, height } = pane.getBoundingClientRect();
        return { x: left - box.left, y: top - box.top, width, height, radius: parseFloat(getComputedStyle(pane).borderTopLeftRadius) };
      }));
      kick();
    };
    const turned = ({ target }: Event) => {
      const tab = (target as HTMLElement).closest("label")?.getBoundingClientRect();
      paper(tab && at({ clientX: tab.left + tab.width / 2, clientY: tab.top + tab.height / 2 }));
    };
    const moved = (event: PointerEvent) => {
      const here = at(event);
      if (last && Math.hypot(here.x - last.x, here.y - last.y) < 14) return;
      if (last) marble.comb(last, here);
      last = here;
      kick();
    };
    const left = () => (last = null);
    const pressed = (event: PointerEvent) => {
      if ((event.target as HTMLElement).closest(".glass, .notebook")) return;
      const n = drops.length;
      drops = [...drops, { id: `${event.timeStamp}`, ...at(event), radius: 20 + ((n * 13) % 21), ink: [4, 2, 5, 1][n % 4]!, bright: n % 4 === 0 }].slice(-12);
      marble.drops(drops);
      kick();
    };
    const repaint = () => paper();
    const lost = () => {
      seen = false;
      delete cover.dataset.ink;
    };

    paper();
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(cover);
    const view = new IntersectionObserver(([entry]) => {
      seen = entry!.isIntersecting;
      if (seen) kick();
    });
    view.observe(cover);
    cover.addEventListener("change", turned);
    cover.addEventListener("pointermove", moved);
    cover.addEventListener("pointerleave", left);
    cover.addEventListener("pointerdown", pressed);
    canvas.addEventListener("webglcontextlost", lost);
    dark.addEventListener("change", repaint);
    calm.addEventListener("change", repaint);
    return () => {
      if (asked) cancelAnimationFrame(asked);
      sizes.disconnect();
      view.disconnect();
      cover.removeEventListener("change", turned);
      cover.removeEventListener("pointermove", moved);
      cover.removeEventListener("pointerleave", left);
      cover.removeEventListener("pointerdown", pressed);
      canvas.removeEventListener("webglcontextlost", lost);
      dark.removeEventListener("change", repaint);
      calm.removeEventListener("change", repaint);
      delete cover.dataset.ink;
      marble.destroy();
    };
  }, []);
  return <canvas ref={ref} className="ink" aria-hidden="true" />;
}
