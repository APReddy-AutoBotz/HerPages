// Lets plain Node run the TypeScript commands, on Windows too: node services/project/run.mjs setup
import { register } from "tsx/esm/api";

register();
await import("./src/cli.ts");
