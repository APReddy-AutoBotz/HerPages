import { base64ToBytes } from "@herpages/vault-native/crypto";
import { describe, expect, it } from "vitest";
import { sizeOfJpeg } from "./photo-size";

/** Real files, each written by a picture library (Pillow 13) and a few pixels large. */
const BASELINE_5_BY_3 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAADAAUDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDOooorzD6k/9k=";
const PROGRESSIVE_7_BY_2 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wgARCAACAAcDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUAQEAAAAAAAAAAAAAAAAAAAAE/9oADAMBAAIQAxAAAAGeGj//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAn//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/AX//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/AX//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/An//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IX//2gAMAwEAAgADAAAAEP8A/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxB//9k=";
/** Stored 6 wide and 4 high, with a camera's note that it is shown turned by a quarter. */
const ON_ITS_SIDE_6_BY_4 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAEAAYDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDNooormPDP/9k=";
/** The same picture with a note that it is shown as stored. */
const UPRIGHT_6_BY_4 = ON_ITS_SIDE_6_BY_4.replace("AAMAAAABAAYAAAAAAAD", "AAMAAAABAAEAAAAAAAD");

const SOI = [0xff, 0xd8];
const part = (marker: number, body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
/** A frame header for one grey channel. */
const frame = (marker: number, width: number, height: number) => part(marker, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]);
const jpeg = (...parts: number[][]) => new Uint8Array([...SOI, ...parts.flat()]);
const JFIF = part(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
/** A camera's note in either byte order, saying which way up the picture is shown, with anything after it. */
function note(way: number, little: boolean, after: number[] = []) {
  const two = (n: number) => (little ? [n & 0xff, n >> 8] : [n >> 8, n & 0xff]);
  const four = (n: number) => (little ? [...two(n & 0xffff), ...two(n >>> 16)] : [...two(n >>> 16), ...two(n & 0xffff)]);
  const order = little ? [0x49, 0x49] : [0x4d, 0x4d];
  return part(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, ...order, ...two(42), ...four(8), ...two(1), ...two(0x0112), ...two(3), ...four(1), ...two(way), 0, 0, ...four(0), ...after]);
}

describe("how large a photo is, read from the photo itself", () => {
  it("reads real files, in the ordinary and in the progressive kind", () => {
    expect(sizeOfJpeg(base64ToBytes(BASELINE_5_BY_3))).toEqual({ width: 5, height: 3 });
    expect(sizeOfJpeg(base64ToBytes(PROGRESSIVE_7_BY_2))).toEqual({ width: 7, height: 2 });
  });

  it("gives the size as the picture is shown when a camera stored it lying on its side", () => {
    expect(sizeOfJpeg(base64ToBytes(ON_ITS_SIDE_6_BY_4))).toEqual({ width: 4, height: 6 });
    expect(sizeOfJpeg(base64ToBytes(UPRIGHT_6_BY_4))).toEqual({ width: 6, height: 4 });
    for (const little of [true, false]) {
      for (const way of [1, 2, 3, 4]) expect(sizeOfJpeg(jpeg(note(way, little), frame(0xc0, 1600, 900)))).toEqual({ width: 1600, height: 900 });
      for (const way of [5, 6, 7, 8]) expect(sizeOfJpeg(jpeg(note(way, little), frame(0xc0, 1600, 900)))).toEqual({ width: 900, height: 1600 });
    }
  });

  it("is not misled by a small copy of the picture inside a camera's note, by tables or by filler bytes", () => {
    const smallCopy = [...SOI, ...frame(0xc0, 160, 120), 0xff, 0xd9];
    expect(sizeOfJpeg(jpeg(JFIF, note(1, false, smallCopy), frame(0xc0, 1600, 1200)))).toEqual({ width: 1600, height: 1200 });
    const tables = [part(0xdb, new Array<number>(65).fill(1)), part(0xc4, new Array<number>(28).fill(0)), part(0xcc, [0, 0])];
    expect(sizeOfJpeg(jpeg(JFIF, ...tables, [0xff, 0xff, 0xff], frame(0xc2, 720, 1600)))).toEqual({ width: 720, height: 1600 });
    for (const kind of [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]) {
      expect(sizeOfJpeg(jpeg(frame(kind, 1024, 65535)))).toEqual({ width: 1024, height: 65535 });
    }
  });

  it("says nothing rather than something wrong", () => {
    const whole = base64ToBytes(BASELINE_5_BY_3);
    const header = whole.findIndex((byte, i) => byte === 0xff && whole[i + 1] === 0xc0);
    expect(header).toBeGreaterThan(0);
    // Cut off anywhere before the end of its frame header.
    const end = header + 2 + ((whole[header + 2] << 8) | whole[header + 3]);
    for (let length = 0; length < end; length++) expect(sizeOfJpeg(whole.subarray(0, length))).toBeNull();
    expect(sizeOfJpeg(whole.subarray(0, end))).toEqual({ width: 5, height: 3 });
    // A PNG, nothing, and a file whose picture begins before anything said how large it is.
    expect(sizeOfJpeg(base64ToBytes("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg=="))).toBeNull();
    expect(sizeOfJpeg(new Uint8Array())).toBeNull();
    expect(sizeOfJpeg(jpeg(JFIF, part(0xda, [1, 1, 0, 0, 63, 0]), frame(0xc0, 5, 3)))).toBeNull();
    expect(sizeOfJpeg(jpeg(JFIF, [0xff, 0xd9], frame(0xc0, 5, 3)))).toBeNull();
    // Not a marker where one must be, a length that cannot be, a size of nothing, and a note that is cut short.
    expect(sizeOfJpeg(jpeg(JFIF, [0x12, 0x34, 0x56, 0x78], frame(0xc0, 5, 3)))).toBeNull();
    expect(sizeOfJpeg(jpeg([0xff, 0xe0, 0, 1], frame(0xc0, 5, 3)))).toBeNull();
    expect(sizeOfJpeg(jpeg(frame(0xc0, 0, 3)))).toBeNull();
    expect(sizeOfJpeg(jpeg(frame(0xc0, 5, 0)))).toBeNull();
    expect(sizeOfJpeg(jpeg(part(0xc0, [8, 0, 3])))).toBeNull();
    expect(sizeOfJpeg(jpeg(part(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 200]), frame(0xc0, 5, 3)))).toEqual({ width: 5, height: 3 });
    expect(sizeOfJpeg(jpeg(part(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 9, 1, 0x12]), frame(0xc0, 5, 3)))).toEqual({ width: 5, height: 3 });
  });
});
