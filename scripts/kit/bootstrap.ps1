# SentriFace Live qualification kit setup and launch for Windows.
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\kit\bootstrap.ps1 -Action test|start|setup|full [--yes|--status|--stop]
# Works in a standard (non-administrator) account. Nothing is installed outside
# this folder; every download is pinned and checked against its SHA-256.
# -Extra carries the launcher's own options (for example "--yes") as one string, so
# PowerShell never tries to bind them as its own parameters.
param([ValidateSet("test", "start", "setup", "full")][string]$Action = "test", [string]$Extra = "")
$Rest = @($Extra -split "\s+" | Where-Object { $_ -match '^--(yes|status|stop|new|plan|rehearsal)$' })
$ErrorActionPreference = "Stop"
# Started from PowerShell 7 (for example `cmd /c Run-Full-Qualification.cmd` in an agent's pwsh terminal),
# Windows PowerShell 5.1 inherits PowerShell 7's PSModulePath. It then resolves Microsoft.PowerShell.Utility and
# Microsoft.PowerShell.Archive to PowerShell 7's copies, cannot load them, and the commands those modules define
# in script (Get-FileHash, Expand-Archive and others) are missing: "Get-FileHash is not recognized" (final-kit
# run 52143085481). Keep only Windows PowerShell's own module folders, for this process and everything it starts.
if ($PSVersionTable.PSEdition -ne "Core") {
  $own = @($env:PSModulePath -split ";" | Where-Object { $_ -and $_ -notmatch '\\PowerShell\\' })
  $env:PSModulePath = (@($own) + (Join-Path $PSHOME "Modules") | Select-Object -Unique) -join ";"
}
$ProgressPreference = "SilentlyContinue"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $Root
$Kit = Join-Path $Root ".kit"
New-Item -ItemType Directory -Force -Path (Join-Path $Kit "dl"), (Join-Path $Kit "cache") | Out-Null
$env:npm_config_cache = Join-Path $Kit "cache\npm"
$env:ELECTRON_CACHE = Join-Path $Kit "cache\electron"
$env:electron_config_cache = $env:ELECTRON_CACHE
$env:npm_config_update_notifier = "false"; $env:npm_config_fund = "false"; $env:npm_config_audit = "false"

function Say($text) { Write-Host ""; Write-Host $text -ForegroundColor Cyan }
function Fail($text) {
  Write-Host ""; Write-Host $text -ForegroundColor Red
  # Unattended runs (--yes) never wait for a key press.
  if ($env:SFL_UNATTENDED -ne "1") { Read-Host "Press Enter to close this window" | Out-Null }
  exit 1
}
# SHA-256 with .NET directly: no PowerShell module is needed, so it works in Windows PowerShell 5.1 and
# PowerShell 7 whatever the module path. Every checksum check stays mandatory.
function Sha256($path) {
  $full = (Resolve-Path -LiteralPath $path).ProviderPath
  $stream = [System.IO.File]::OpenRead($full)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try { return ([System.BitConverter]::ToString($sha.ComputeHash($stream)) -replace "-", "").ToLowerInvariant() }
  finally { $sha.Dispose(); $stream.Dispose() }
}
function Expand-Zip($zip, $into) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [System.IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path -LiteralPath $zip).ProviderPath, $into)
}

# Only one setup at a time.
# The lock names the process and its start time: after a restart another program may have the
# same process id, and an unattended run must still be able to continue.
$lock = Join-Path $Kit "setup.lock"
function StartTicks($id) { try { (Get-Process -Id $id -ErrorAction Stop).StartTime.ToUniversalTime().Ticks } catch { $null } }
if (Test-Path $lock -PathType Leaf) {
  $owner = @((Get-Content $lock -Raw -ErrorAction SilentlyContinue) -split "\s+" | Where-Object { $_ })
  if ($owner.Count -ge 1 -and $owner[0] -match '^\d+$') {
    $ticks = StartTicks ([int]$owner[0])
    if ($ticks -and ($owner.Count -lt 2 -or "$ticks" -eq $owner[1])) { Fail "The kit is already being set up in another window." }
  }
}
Remove-Item -Recurse -Force $lock -ErrorAction SilentlyContinue
Set-Content -LiteralPath $lock -Value "$PID $(StartTicks $PID)"
try {
  # Files from a downloaded ZIP carry the "from the internet" mark. Clear it for this folder only.
  Get-ChildItem -LiteralPath $Root -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notlike "*\node_modules\*" } | Unblock-File -ErrorAction SilentlyContinue

  if ($env:PROCESSOR_ARCHITECTURE -ne "AMD64") { Fail "This kit is for Windows x64. This computer reports $($env:PROCESSOR_ARCHITECTURE)." }
  $NodeVersion = "24.24.0"
  $NodeSum = "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
  $NodeDir = Join-Path $Kit "node"
  $Node = Join-Path $NodeDir "node.exe"

  # 1. Node.js: the kit's own pinned copy.
  if (-not (Test-Path $Node)) {
    Say "Step 1 of 4 - Downloading Node.js $NodeVersion for this kit (about 35 MB, once)"
    $zip = Join-Path $Kit "dl\node-v$NodeVersion-win-x64.zip"
    if (-not (Test-Path $zip) -or (Sha256 $zip) -ne $NodeSum) {
      try { Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$NodeVersion/node-v$NodeVersion-win-x64.zip" -OutFile "$zip.part" }
      catch { Fail "The Node.js download failed. Check the internet connection and start the kit again." }
      if ((Sha256 "$zip.part") -ne $NodeSum) { Remove-Item -Force "$zip.part"; Fail "The Node.js download did not match its published checksum, so it was deleted. Start the kit again." }
      Move-Item -Force "$zip.part" $zip
    }
    $tmp = Join-Path $Kit "node.tmp"
    if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
    Expand-Zip $zip $tmp
    if (Test-Path $NodeDir) { Remove-Item -Recurse -Force $NodeDir }
    Move-Item (Join-Path $tmp "node-v$NodeVersion-win-x64") $NodeDir
    Remove-Item -Recurse -Force $tmp
  }
  $env:Path = "$NodeDir;$env:Path"
  $env:SFL_NODE = $Node

  # 2. JavaScript components (pinned by package-lock.json) and the Electron runtime.
  $lockHash = Sha256 (Join-Path $Root "package-lock.json")
  $stamp = Join-Path $Kit "npm.lock"
  if (-not (Test-Path (Join-Path $Root "node_modules\electron")) -or -not (Test-Path $stamp) -or (Get-Content $stamp -Raw).Trim() -ne $lockHash) {
    Say "Step 2 of 4 - Installing SentriFace Live's pinned components into this folder (about 450 MB, once)"
    & (Join-Path $NodeDir "npm.cmd") ci --no-audit --no-fund --loglevel=error
    if ($LASTEXITCODE -ne 0) { Fail "Installing the components failed. Check the internet connection and start the kit again." }
    Set-Content -LiteralPath $stamp -Value $lockHash
  }
  & $Node (Join-Path $Root "node_modules\electron\install.js")
  if ($LASTEXITCODE -ne 0) { Fail "The Electron runtime could not be downloaded or verified. Start the kit again." }

  # 3. Camera worker: the kit's prebuilt copy (checksum-verified), or one built from source.
  $KitBin = Join-Path $Root "kit\bin\win32-x64"
  $built = Join-Path $Root "worker\target\release\sentriface-live-camera.exe"
  if (Test-Path (Join-Path $KitBin "sentriface-live-camera.exe")) {
    foreach ($line in Get-Content (Join-Path $KitBin "SHA256SUMS")) {
      $parts = $line -split "\s+", 2
      if ($parts.Count -eq 2 -and (Sha256 (Join-Path $KitBin $parts[1].Trim())) -ne $parts[0]) { Fail "The camera worker in this kit is damaged (checksum mismatch). Download the kit again." }
    }
    $env:SFL_WORKER = Join-Path $KitBin "sentriface-live-camera.exe"
  } elseif (Test-Path $built) {
    $env:SFL_WORKER = $built
  } elseif (Get-Command cargo -ErrorAction SilentlyContinue) {
    Say "Building the camera worker from source with Rust"
    Push-Location (Join-Path $Root "worker"); cargo build --release --locked; $code = $LASTEXITCODE; Pop-Location
    if ($code -ne 0) { Fail "Building the camera worker failed." }
    $env:SFL_WORKER = $built
  } else { Fail "This kit has no camera worker for Windows x64 and Rust is not installed. Download the Windows kit." }

  # 4. Interface build and the test-only synthetic camera laboratory (FFmpeg, MediaMTX).
  if (-not (Test-Path (Join-Path $Root "dist\renderer\index.html"))) {
    Say "Step 3 of 4 - Preparing the interface"
    & $Node (Join-Path $Root "node_modules\vite\bin\vite.js") build --config vite.config.mjs --logLevel warn
    if ($LASTEXITCODE -ne 0) { Fail "Preparing the interface failed." }
  }
  if (-not (Test-Path (Join-Path $Root ".lab-runtime\ffmpeg"))) { Say "Step 4 of 4 - Downloading the test-only camera laboratory (about 120 MB, once)" }
  & $Node (Join-Path $Root "lab\lab.mjs") fetch | Out-Null
  if ($LASTEXITCODE -ne 0) { Fail "The camera laboratory could not be downloaded or verified. Check the internet connection and start the kit again." }
  $Electron = (& $Node -e "process.stdout.write(require('electron'))")
} finally {
  Remove-Item -Recurse -Force $lock -ErrorAction SilentlyContinue
}

switch ($Action) {
  "setup" { Say "Setup complete." }
  "test" { Say "Opening the SentriFace Live qualification console. You can minimise this window."; & $Electron (Join-Path $Root "qualify\console\main.cjs") }
  "start" { Say "Opening SentriFace Live with four synthetic cameras. Close its window to finish."; & $Node (Join-Path $Root "qualify\engine.mjs") demo }
  "full" { & $Node (Join-Path $Root "qualify\engine.mjs") campaign --preset auto @Rest; exit $LASTEXITCODE }
}
