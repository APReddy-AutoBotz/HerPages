// What two pictures of a phone's screen have in common. The phone journeys use it for two questions: is the picture
// that a phone keeps of an app, for its list of open apps, a picture of what she had on the screen? And is the photo
// on her Page the photo she chose? It is plain arithmetic on how light each part of a picture is. No test code is in
// the app.
import { crc32, deflateSync, inflateSync } from "node:zlib";

/** The pixels of a screenshot: a PNG with 8 bits for each colour, with or without transparency, and not interlaced. */
export function pixelsOfPng(png) {
  let width = 0, height = 0, channels = 0;
  const packed = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at), type = png.toString("latin1", at + 4, at + 8), body = png.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      [width, height, channels] = [body.readUInt32BE(0), body.readUInt32BE(4), body[9] === 6 ? 4 : body[9] === 2 ? 3 : 0];
      if (body[8] !== 8 || !channels || body[12] !== 0) throw new Error("Not a picture this can read");
    }
    if (type === "IDAT") packed.push(body);
    at += 12 + length;
  }
  // Each row was stored as its difference from the pixel before, the row above, or both.
  const stored = inflateSync(Buffer.concat(packed)), row = width * channels, pixels = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    const how = stored[y * (row + 1)], from = y * (row + 1) + 1, to = y * row;
    for (let x = 0; x < row; x++) {
      const left = x >= channels ? pixels[to + x - channels] : 0, up = y ? pixels[to + x - row] : 0, corner = x >= channels && y ? pixels[to + x - row - channels] : 0;
      const guess = left + up - corner, byLeft = Math.abs(guess - left), byUp = Math.abs(guess - up), byCorner = Math.abs(guess - corner);
      const before = how === 0 ? 0 : how === 1 ? left : how === 2 ? up : how === 3 ? (left + up) >> 1 : byLeft <= byUp && byLeft <= byCorner ? left : byUp <= byCorner ? up : corner;
      pixels[to + x] = (stored[from + x] + before) & 255;
    }
  }
  return { width, height, channels, pixels };
}

/** A picture as a PNG with 8 bits for each of red, green and blue: what pixelsOfPng reads back. */
export function pngOf({ width, height, channels, pixels }) {
  const row = width * 3 + 1, rows = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let colour = 0; colour < 3; colour++) rows[y * row + 1 + x * 3 + colour] = pixels[(y * width + x) * channels + colour];
    }
  }
  const part = (type, body) => {
    const named = Buffer.concat([Buffer.from(type, "latin1"), body]), ends = Buffer.alloc(8);
    ends.writeUInt32BE(body.length, 0);
    ends.writeUInt32BE(crc32(named), 4);
    return Buffer.concat([ends.subarray(0, 4), named, ends.subarray(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))]);
}

/**
 * A picture of square grey fields, each as light as a list says, row by row from the top left. A phone can make it
 * smaller, pack it as a JPEG and draw it again, and every field is still where it was and as light as it was.
 */
export function fields(lights, columns, side) {
  const width = columns * side, height = (lights.length / columns) * side, pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) pixels.fill(lights[Math.floor(y / side) * columns + Math.floor(x / side)], (y * width + x) * 3, (y * width + x) * 3 + 3);
  }
  return { width, height, channels: 3, pixels };
}

/**
 * The pixels of a BMP as a Mac's `sips` writes one: 24 or 32 bits for each pixel and not compressed. Rows are stored
 * from the bottom up unless the height is negative, and each row is filled up to a multiple of four bytes.
 */
export function pixelsOfBmp(bmp) {
  if (bmp.toString("latin1", 0, 2) !== "BM") throw new Error("Not a BMP");
  const start = bmp.readUInt32LE(10), header = bmp.readUInt32LE(14), width = bmp.readInt32LE(18), tall = bmp.readInt32LE(22), bits = bmp.readUInt16LE(28), packing = bmp.readUInt32LE(30);
  const bytes = bits >> 3, height = Math.abs(tall);
  if ((bits !== 24 && bits !== 32) || (packing !== 0 && packing !== 3) || width <= 0 || !height) throw new Error(`Not a BMP this can read: ${bits} bits, packing ${packing}`);
  // With packing 3 the header says which byte of a pixel holds which colour. Otherwise it is blue, green, red.
  const byteOf = (mask, otherwise) => (mask === 0xff ? 0 : mask === 0xff00 ? 1 : mask === 0xff0000 ? 2 : mask === 0xff000000 ? 3 : otherwise);
  const masked = packing === 3 && header >= 52;
  const [red, green, blue] = masked ? [byteOf(bmp.readUInt32LE(54), 2), byteOf(bmp.readUInt32LE(58), 1), byteOf(bmp.readUInt32LE(62), 0)] : [2, 1, 0];
  const row = (width * bytes + 3) & ~3, pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    const from = start + (tall > 0 ? height - 1 - y : y) * row;
    for (let x = 0; x < width; x++) {
      const at = from + x * bytes, to = (y * width + x) * 3;
      pixels[to] = bmp[at + red];
      pixels[to + 1] = bmp[at + green];
      pixels[to + 2] = bmp[at + blue];
    }
  }
  return { width, height, channels: 3, pixels };
}

/**
 * How light each cell of a grid is that is laid over one part of a picture, from 0 for black to 255 for white. The
 * part is given as left, top, right, bottom; without one the grid lies over the whole picture.
 */
export function light({ width, height, channels, pixels }, [left, top, right, bottom] = [0, 0, width, height], columns = 24, rows = 40) {
  [left, top, right, bottom] = [Math.max(0, left), Math.max(0, top), Math.min(width, right), Math.min(height, bottom)];
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const x0 = left + Math.floor(((right - left) * c) / columns), x1 = Math.max(x0 + 1, left + Math.floor(((right - left) * (c + 1)) / columns));
      const y0 = top + Math.floor(((bottom - top) * r) / rows), y1 = Math.max(y0 + 1, top + Math.floor(((bottom - top) * (r + 1)) / rows));
      let sum = 0, count = 0;
      for (let y = y0; y < y1 && y < height; y++) {
        for (let x = x0; x < x1 && x < width; x++) {
          const at = (y * width + x) * channels;
          sum += 0.299 * pixels[at] + 0.587 * pixels[at + 1] + 0.114 * pixels[at + 2];
          count++;
        }
      }
      cells.push(count ? sum / count : 0);
    }
  }
  return cells;
}

const mean = (cells) => cells.reduce((sum, cell) => sum + cell, 0) / cells.length;

/** How uneven a grid is: the spread of its light. 0 is one flat colour. A screen with words and a picture has 20 and more. */
export function unevenness(cells) {
  const middle = mean(cells);
  return Math.sqrt(mean(cells.map((cell) => (cell - middle) ** 2)));
}

/**
 * How alike two grids of the same size are. 1 is the same picture, also when one of them is paler, darker or smaller.
 * 0 is nothing in common, and a flat picture is like nothing. Below 0 one is light where the other is dark.
 */
export function alike(a, b) {
  if (a.length !== b.length) throw new Error("The two grids are not of one size");
  const [ofA, ofB] = [mean(a), mean(b)], [byA, byB] = [unevenness(a), unevenness(b)];
  if (byA < 1 || byB < 1) return 0;
  return mean(a.map((cell, i) => (cell - ofA) * (b[i] - ofB))) / (byA * byB);
}

/**
 * How much the same screen two parts of two pictures show, from 1 for the same screen to about 0 for nothing in
 * common. Both are looked at coarsely, six cells across and ten down, so that a copy of a screen still counts as that
 * screen when it is smaller or cut a little differently, as it is in a list of open apps.
 */
export const sameScreen = (one, partOfOne, other, partOfOther) => alike(light(one, partOfOne, 6, 10), light(other, partOfOther, 6, 10));

/** The middle of a part of a picture: what is left when a share is cut off on every side. */
export function middleOf([left, top, right, bottom], share = 0.15) {
  const [across, down] = [(right - left) * share, (bottom - top) * share];
  return [Math.round(left + across), Math.round(top + down), Math.round(right - across), Math.round(bottom - down)];
}
