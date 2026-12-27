/**
 * How wide and how high a JPEG is when it is shown, read from its own first bytes.
 *
 * React Native can be asked for a picture's size, but on Android it refuses the question for a picture that exists
 * only in memory, and her photos exist nowhere else once they are decrypted. Every photo in a notebook is a JPEG the
 * app drew itself (pick-photo.ts), so the answer is in the bytes the app already holds. See ADR-032.
 */
export function sizeOfJpeg(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let onItsSide = false;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    // A filler byte before the marker.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // Markers that stand alone.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
      continue;
    }
    // The picture itself begins, or the file ends, and nothing has said how large it is.
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const start = at + 4, end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    // The frame header, in any of its thirteen kinds. 0xc4, 0xc8 and 0xcc are tables, not frames.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (length < 7) return null;
      const height = (bytes[start + 1] << 8) | bytes[start + 2], width = (bytes[start + 3] << 8) | bytes[start + 4];
      if (width === 0 || height === 0) return null;
      return onItsSide ? { width: height, height: width } : { width, height };
    }
    // A camera's note can hold a small copy of the picture with a frame header of its own: it is stepped over whole.
    if (marker === 0xe1 && liesOnItsSide(bytes.subarray(start, end))) onItsSide = true;
    at = end;
  }
  return null;
}

/** Whether a camera's note says the picture is stored lying on its side, so that it is shown turned by a quarter. */
function liesOnItsSide(note: Uint8Array): boolean {
  const NAME = [0x45, 0x78, 0x69, 0x66, 0, 0];
  if (note.length < 14 || NAME.some((byte, i) => note[i] !== byte)) return false;
  const tiff = note.subarray(6);
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!little && !(tiff[0] === 0x4d && tiff[1] === 0x4d)) return false;
  const two = (from: number) => (from + 2 > tiff.length ? -1 : little ? tiff[from] | (tiff[from + 1] << 8) : (tiff[from] << 8) | tiff[from + 1]);
  const four = (from: number) => (two(from) < 0 || two(from + 2) < 0 ? -1 : little ? two(from) + two(from + 2) * 65536 : two(from) * 65536 + two(from + 2));
  if (two(2) !== 42) return false;
  const list = four(4), entries = list < 0 ? -1 : two(list);
  for (let i = 0; i < entries; i++) {
    const entry = list + 2 + i * 12;
    if (two(entry) === 0x0112) {
      const way = two(entry + 8);
      return way >= 5 && way <= 8;
    }
  }
  return false;
}
