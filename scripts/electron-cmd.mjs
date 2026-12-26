// Resolve the Electron executable and the launch flags for this environment.
// SFL_ELECTRON_FLAGS lets an engineering container add switches it needs
// (for example --no-sandbox when it can only run as root). It is never set by
// default and is refused by the prototype's packaged-launch guard.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export function electronCommand() {
  const binary = require("electron");
  const extra = (process.env.SFL_ELECTRON_FLAGS || "").split(/\s+/).filter(Boolean);
  return { binary, extra };
}
