import { existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

// Vision bridge extension (agent-vision-toolkit vision.ts). When present in the
// global Pi extensions directory, it is loaded as an additional extension so
// delegated Pi tasks can describe images for text-only models. Kept isolated:
// noExtensions stays true and only this one file is injected.
const VISION_EXTENSION_REL = join("agent", "extensions", "vision.ts");

export function resolveVisionExtensionPath(home = homedir()) {
  const path = join(home, ".pi", VISION_EXTENSION_REL);
  return existsSync(path) ? path : null;
}
