import { check } from "./check.js";
import { HOW, person } from "./person.js";
import { phone } from "./phone.js";
import { PleaseFix } from "./settings.js";
import { setUp } from "./setup.js";
import { tryOut } from "./try.js";
import { walk } from "./walk.js";

const say = (line: string) => console.log(line);
const MARKS = { ok: "OK      ", look: "LOOK    ", problem: "PROBLEM " };

async function report(): Promise<boolean> {
  const found = await check();
  for (const { state, about, words } of found) say(`${MARKS[state]} ${about}: ${words}`);
  const problems = found.filter((f) => f.state === "problem").length;
  say(problems > 0 ? `\n${problems} to put right. Then run "pnpm project:check" again.` : "\nThe project is ready. LOOK lines are for you to decide or to do by hand.");
  return problems === 0;
}

const commands: Record<string, (args: string[]) => Promise<unknown>> = {
  async setup() {
    await setUp(say);
    say("\nNow trying it out:");
    if (!(await report())) process.exitCode = 1;
  },
  async check() {
    if (!(await report())) process.exitCode = 1;
  },
  person: (args) => person(args, say),
  phone: async () => phone(say),
  async walk() {
    say("Going through every part of the service with made-up people. This takes a few minutes.\n");
    if ((await walk(say)).faults > 0) process.exitCode = 1;
    // The worker and the website are other programs; nothing is left to wait for.
    setTimeout(() => process.exit(), 2000);
  },
  async try() {
    const running = await tryOut(say);
    for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void running.stop().then(() => process.exit(0)));
  },
};

const [name = "", ...args] = process.argv.slice(2).filter((arg) => arg !== "--");
// Only a name from the list above: "constructor" is a property of every object, and no command.
const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
try {
  if (!command) throw new PleaseFix(`pnpm project:setup, pnpm project:check, pnpm project:try, pnpm project:walk, pnpm project:phone, or ${HOW}`);
  await command(args);
} catch (error) {
  if (!(error instanceof PleaseFix)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
