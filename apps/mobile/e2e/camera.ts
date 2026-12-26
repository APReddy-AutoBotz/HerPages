import { tmpdir } from "node:os";
import { join } from "node:path";

/** What the browser's invented camera sees. A test writes the picture before it opens the camera. Tests side by side have one each. */
export const CAMERA = join(tmpdir(), `herpages-camera-${process.env.TEST_PARALLEL_INDEX ?? 0}.mjpeg`);
