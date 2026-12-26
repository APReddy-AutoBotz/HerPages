import { tmpdir } from "node:os";
import { join } from "node:path";

/** What the browser's invented camera sees. A test writes the picture before it opens the camera. */
export const CAMERA = join(tmpdir(), "herpages-camera.mjpeg");
