// Regression for final-kit run 52143085481: Run-Full-Qualification.cmd started from a PowerShell 7 terminal
// stopped with "Get-FileHash is not recognized". Windows PowerShell 5.1 had inherited PowerShell 7's module
// path, so the commands Microsoft.PowerShell.Utility and .Archive define in script were missing.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { winPsEnv } from "../../qualify/sysmon.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("the kit bootstrap hashes and unzips with .NET only and keeps every checksum check", () => {
  const ps = read("scripts/kit/bootstrap.ps1");
  const code = ps.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  assert.doesNotMatch(code, /Get-FileHash|Expand-Archive/, "no command from a script-defined module");
  assert.match(code, /System\.Security\.Cryptography\.SHA256\]::Create\(\)/);
  assert.match(code, /System\.IO\.Compression\.ZipFile\]::ExtractToDirectory/);
  // Mandatory checks still present: Node.js download, package lock stamp, every prebuilt binary.
  assert.match(code, /\(Sha256 "\$zip\.part"\) -ne \$NodeSum/);
  assert.match(code, /Sha256 \(Join-Path \$Root "package-lock\.json"\)/);
  assert.match(code, /Sha256 \(Join-Path \$KitBin \$parts\[1\]\.Trim\(\)\)\) -ne \$parts\[0\]/);
  // PowerShell 7 module folders are dropped before anything else runs, in Windows PowerShell only.
  const first = code.indexOf("PSModulePath");
  assert.ok(first > 0 && first < code.indexOf("function Sha256"));
  assert.match(code, /\$PSVersionTable\.PSEdition -ne "Core"/);
});

test("every Windows launcher clears the inherited module path before starting Windows PowerShell", () => {
  for (const f of ["Test-SentriFace-Live.cmd", "Start-SentriFace-Live.cmd", "Run-Full-Qualification.cmd"]) {
    const s = read(f);
    const clear = s.indexOf('set "PSModulePath="');
    assert.ok(clear > 0 && clear < s.indexOf("powershell.exe"), f);
    assert.ok(s.includes("\r\n") && !/[^\r]\n/.test(s), `${f} keeps CRLF line endings`);
  }
});

test("Windows PowerShell children of the engine get no PowerShell 7 module path", () => {
  const env = winPsEnv({ PATH: "x", PSModulePath: "C:\\Program Files\\PowerShell\\7\\Modules", psmodulepath: "y", Other: "z" });
  assert.deepEqual(env, { PATH: "x", Other: "z" });
  for (const f of ["qualify/engine.mjs", "qualify/sysmon.mjs"]) {
    const s = read(f);
    const spawns = s.match(/(spawn|execFileSync)\("powershell\.exe"[^;]*;/gs) || [];
    assert.ok(spawns.length >= 1, f);
    for (const c of spawns) assert.match(c, /winPsEnv\(\)/, `${f}: ${c.slice(0, 60)}`);
  }
});
