import { createElement, useEffect, useRef } from "react";

export interface ScannerProps {
  label: string;
  /** Called for every code it sees, so also many times for the same one. */
  onCode: (text: string) => void;
  onProblem: (problem: "denied" | "none") => void;
}

/** For the browser build, which exists for trying things out. It loads nothing from another site. */
export function Scanner({ label, onCode, onProblem }: ScannerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const latest = useRef({ onCode, onProblem });
  latest.current = { onCode, onProblem };
  useEffect(() => {
    let stream: MediaStream | null = null, over = false, timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      const { default: read } = await import("jsqr");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      } catch (error) {
        return latest.current.onProblem(error instanceof DOMException && error.name === "NotAllowedError" ? "denied" : "none");
      }
      const picture = video.current;
      if (over || !picture) return stream.getTracks().forEach((track) => track.stop());
      picture.srcObject = stream;
      await picture.play().catch(() => undefined);
      const canvas = document.createElement("canvas"), look = canvas.getContext("2d", { willReadFrequently: true })!;
      const next = () => {
        if (over) return;
        if (picture.videoWidth > 0) {
          canvas.width = picture.videoWidth;
          canvas.height = picture.videoHeight;
          look.drawImage(picture, 0, 0);
          const { data, width, height } = look.getImageData(0, 0, canvas.width, canvas.height);
          const found = read(data, width, height);
          if (found?.data) latest.current.onCode(found.data);
        }
        timer = setTimeout(next, 250);
      };
      next();
    })();
    return () => {
      over = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  return createElement("video", { ref: video, "aria-label": label, playsInline: true, muted: true, style: { width: "100%", aspectRatio: "3 / 4", borderRadius: 24, objectFit: "cover", background: "#000" } });
}
