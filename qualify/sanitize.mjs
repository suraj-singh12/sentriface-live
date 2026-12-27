// Remove personal and machine-identifying details from anything exported.
// Results carry the computer's model-level facts (OS version, CPU model, memory,
// GPU vendor) but never user names, host names, home or kit paths, serial
// numbers, network addresses other than loopback, or credentials.
import os from "node:os";
import path from "node:path";

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function sanitizer({ kitRoot = null, extra = [], user = undefined, host = undefined, home = undefined } = {}) {
  home = home ?? os.homedir();
  if (user === undefined) { try { user = os.userInfo().username; } catch { user = ""; } }
  host = host ?? os.hostname();
  const rules = [];
  // Paths are replaced wherever they occur.
  const addPath = (value, label) => {
    if (!value || value.length < 3) return;
    for (const v of new Set([value, value.replace(/\\/g, "/"), value.replace(/\//g, "\\"), value.replace(/\\/g, "\\\\")])) {
      rules.push([new RegExp(escape(v), "gi"), label]);
    }
  };
  // Names are replaced only as whole words, so a short user name such as "max"
  // never alters field names like "maxOpenFrames".
  const addWord = (value, label) => {
    if (!value || value.length < 2) return;
    rules.push([new RegExp(`(?<![A-Za-z0-9_-])${escape(value)}(?![A-Za-z0-9_-])`, "gi"), label]);
  };
  // Longest first so the kit path wins over the home path that contains it.
  for (const [value, label] of [[kitRoot, "<kit>"], [home, "<home>"], ...extra.map((e) => [e, "<redacted>"])].filter(([v]) => v).sort((a, b) => b[0].length - a[0].length)) {
    addPath(path.resolve(value), label);
    addPath(value, label);
  }
  addWord(user, "<user>");
  addWord(host, "<host>");
  if (host && host.includes(".")) addWord(host.split(".")[0], "<host>");
  const patterns = [
    // URL credentials and authorization headers.
    [/(rtsp|https?):\/\/[^\s/@:"']+:[^\s/@"']+@/gi, "$1://<credentials>@"],
    [/(authorization|password|passwd|secret|token)(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1$2<redacted>"],
    // Non-loopback IPv4 and MAC addresses.
    [/(?<![\d.])(?!127\.)(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/g, "<address>"],
    [/\b[0-9a-f]{2}(?::[0-9a-f]{2}){5}\b/gi, "<mac>"],
    // Hardware serials and UUIDs.
    [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>"],
    [/(serial[_ ]?(?:number)?["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1<redacted>"],
  ];
  return (text) => {
    let out = String(text);
    for (const [re, label] of rules) out = out.replace(re, label);
    for (const [re, label] of patterns) out = out.replace(re, label);
    return out;
  };
}

// Sanitize a JSON-compatible value by round-tripping through its text.
export function sanitizeJson(value, clean) {
  return JSON.parse(clean(JSON.stringify(value)));
}
