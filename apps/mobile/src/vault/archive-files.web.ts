import type { IncomingCopy, OutgoingCopy } from "./archive-files";

export const deliveryWays = ["save"] as const;

export function startCopy(name: string): OutgoingCopy {
  let lines: string[] = [];
  return {
    async write(line) {
      lines.push(line);
    },
    async deliver() {
      const url = URL.createObjectURL(new Blob(lines, { type: "application/octet-stream" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return true;
    },
    discard() {
      lines = [];
    },
  };
}

export function pickCopy(): Promise<IncomingCopy | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.addEventListener("cancel", () => resolve(null));
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      resolve(file ? { name: file.name, chunks: () => slices(file) } : null);
    });
    input.click();
  });
}

const SLICE = 1024 * 1024;

async function* slices(file: Blob): AsyncGenerator<Uint8Array> {
  for (let start = 0; start < file.size; start += SLICE) {
    yield new Uint8Array(await file.slice(start, start + SLICE).arrayBuffer());
  }
}
