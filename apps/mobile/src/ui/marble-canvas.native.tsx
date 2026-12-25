import { createMarble, type Marble } from "@herpages/marble";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { useEffect, useRef, useState } from "react";
import type { MarbleCanvasProps } from "./marble-canvas";

/** Painted at a little over half the screen's own fineness and enlarged: ink is soft, and it saves a small phone most of the work. */
const COARSER = 1.6;

/** On a phone: an OpenGL surface. It is remade when its size changes, because the surface keeps the size it began with. */
export function MarbleCanvas(props: MarbleCanvasProps) {
  return <Surface key={`${Math.round(props.width)}x${Math.round(props.height)}`} {...props} />;
}

function Surface({ width, height, onReady }: MarbleCanvasProps) {
  const ready = useRef(onReady);
  const made = useRef<Marble | null>(null);
  const gone = useRef(false);
  const [cannot, setCannot] = useState(false);
  useEffect(() => {
    ready.current = onReady;
  });
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      ready.current(null);
      made.current = null;
    };
  }, []);
  const begin = (gl: ExpoWebGLRenderingContext) => {
    if (gone.current) return;
    const marble = createMarble(gl);
    if (!marble) return setCannot(true);
    // A phone shows a picture only once it is told that the picture is finished.
    made.current = {
      ...marble,
      draw(now) {
        const moving = marble.draw(now);
        gl.flush();
        gl.endFrameEXP();
        return moving;
      },
    };
    ready.current(made.current);
  };
  if (cannot) return null;
  const w = width / COARSER, h = height / COARSER;
  return (
    <GLView
      msaaSamples={0}
      pointerEvents="none"
      onContextCreate={begin}
      style={{ position: "absolute", width: w, height: h, left: (width - w) / 2, top: (height - h) / 2, transform: [{ scale: COARSER }] }}
    />
  );
}
