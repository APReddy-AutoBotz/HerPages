import { createMarble, type Marble } from "@herpages/marble";
import { useEffect, useRef } from "react";

export interface MarbleCanvasProps {
  width: number;
  height: number;
  /** Called with null when this device cannot paint; the still picture stays. */
  onReady: (marble: Marble | null) => void;
  /** A mouse moving over the ink. Touches are followed by the cover itself. */
  onHover?: (x: number, y: number) => void;
}

/** In a browser: a plain canvas, drawn a little coarser than the screen because ink is soft anyway. */
export function MarbleCanvas({ width, height, onReady, onHover }: MarbleCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const calls = useRef({ onReady, onHover });
  useEffect(() => {
    calls.current = { onReady, onHover };
  });
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    const marble = gl && createMarble(gl);
    calls.current.onReady(marble);
    const cover = canvas.closest<HTMLElement>("[data-marble]");
    const hover = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const box = canvas.getBoundingClientRect();
      calls.current.onHover?.(event.clientX - box.left, event.clientY - box.top);
    };
    cover?.addEventListener("pointermove", hover);
    const lost = () => calls.current.onReady(null);
    canvas.addEventListener("webglcontextlost", lost);
    return () => {
      cover?.removeEventListener("pointermove", hover);
      canvas.removeEventListener("webglcontextlost", lost);
      calls.current.onReady(null);
      marble?.destroy();
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);
  const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
  return <canvas ref={ref} aria-hidden width={Math.round(width * ratio)} height={Math.round(height * ratio)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />;
}
