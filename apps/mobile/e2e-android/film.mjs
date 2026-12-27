// Films the phone's screen for the Android journey. The phone hands over every picture it draws, a quarter as wide
// and as high, and this notes the moment at which each one reached this computer. It runs as a program of its own
// because the journey waits for the phone most of the time, and a program that is waiting cannot note a moment.
// Usage: node e2e-android/film.mjs file-to-write [WIDTHxHEIGHT]. It ends when the phone's `screenrecord` ends.
// No test code is in the app.
import { spawn } from "node:child_process";
import { closeSync, openSync, writeSync } from "node:fs";

const [file, size = "270x600"] = process.argv.slice(2);
if (!file || !/^\d+x\d+$/.test(size)) {
  console.error("Usage: node e2e-android/film.mjs file-to-write [WIDTHxHEIGHT]");
  process.exit(64);
}
const kept = openSync(file, "w");
// `frames` is the phone's own word for this. Each picture comes as five numbers of four bytes each (how many bytes
// follow the first number, how wide, how high, how many bytes a row has, and 3 for "red, green, blue"), and then
// the picture itself with three bytes for every dot. A picture comes whenever something on the screen has changed.
// The phone's `screenrecord` goes on until it is told to stop: its time limit does not count for this kind of film.
const phone = spawn("adb", ["exec-out", "screenrecord", "--output-format=frames", "--size", size, "-"], { stdio: ["ignore", "pipe", "inherit"] });
const HEAD = 20, RED_GREEN_BLUE = 3;
let waiting = [], held = 0, pictures = 0;

function giveUp(why) {
  console.error(why);
  phone.kill();
  closeSync(kept);
  process.exit(65);
}

phone.stdout.on("data", (chunk) => {
  waiting.push(chunk);
  held += chunk.length;
  while (held >= HEAD) {
    if (waiting[0].length < HEAD) waiting = [Buffer.concat(waiting)];
    const follows = waiting[0].readUInt32LE(0), width = waiting[0].readUInt32LE(4), height = waiting[0].readUInt32LE(8), row = waiting[0].readUInt32LE(12), kind = waiting[0].readUInt32LE(16);
    // Whatever the phone says in words comes down the same line. A picture begins with numbers that fit each other.
    if (kind !== RED_GREEN_BLUE || !width || !height || width > 4096 || height > 8192 || row !== width * 3 || follows !== HEAD - 4 + row * height) {
      return giveUp(`The phone sent something that is not a picture: ${JSON.stringify(Buffer.concat(waiting).subarray(0, 400).toString("latin1"))}`);
    }
    if (held < 4 + follows) return;
    const all = waiting.length > 1 ? Buffer.concat(waiting) : waiting[0], moment = Buffer.alloc(8);
    moment.writeDoubleLE(Date.now());
    writeSync(kept, moment);
    writeSync(kept, all, 0, 4 + follows);
    pictures++;
    waiting = [all.subarray(4 + follows)];
    held -= 4 + follows;
  }
});
phone.on("error", (error) => giveUp(`The phone's screenrecord could not be started: ${error.message}`));
// The journey ends a film on the phone. If that did not end it, the journey ends this program, and this ends the film.
process.on("SIGTERM", () => phone.kill());
phone.on("close", (code, signal) => {
  closeSync(kept);
  // Fewer than twenty bytes and then the end: the phone said something short, and that is worth reading.
  if (held > 0) console.error(`The film ended in the middle of a picture. ${held} bytes of it had come${held < 400 ? `: ${JSON.stringify(Buffer.concat(waiting).toString("latin1"))}` : ""}`);
  if (pictures === 0) console.error(`The film has no picture. The phone's screenrecord ended with ${signal ?? code}.`);
  process.exit(0);
});
