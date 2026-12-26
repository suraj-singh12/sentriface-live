// Shared paths for scripts. The worker binary is built by `cargo build --release`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function workerBinary() {
  const name = process.platform === "win32" ? "sentriface-live-camera.exe" : "sentriface-live-camera";
  const candidates = [
    process.env.SFL_WORKER,
    path.join(process.env.CARGO_TARGET_DIR || path.join(ROOT, "worker", "target"), "release", name),
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("Build the camera worker first: ./run.sh build (or cargo build --release in worker/)");
  return found;
}
