# SentriFace Live prototype launcher for Windows PowerShell.
#   .\run.ps1 setup       install pinned JS dependencies and build the worker
#   .\run.ps1 dev         start the synthetic lab and the application
#   .\run.ps1 test        unit tests (Node and Rust) and the end-to-end smoke test
#   .\run.ps1 benchmark   the measured qualification matrix (see docs/TESTING.md)
#   .\run.ps1 lab         only the synthetic camera lab
# Everything stays inside this checkout. Nothing is installed globally.
param([Parameter(Position = 0)][string]$Command = "dev", [Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest)
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
$Root = $PSScriptRoot
if (-not $env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR = Join-Path $Root "worker\target" }
if (-not $env:SFL_WORKER) { $env:SFL_WORKER = Join-Path $env:CARGO_TARGET_DIR "release\sentriface-live-camera.exe" }

function Need($name, $hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) { throw "SentriFace Live needs $name ($hint)." }
}
function Invoke-Checked([scriptblock]$Block) {
  & $Block
  if ($LASTEXITCODE -ne 0) { throw "Command failed with exit code $LASTEXITCODE" }
}
function Build {
  Push-Location worker; try { Invoke-Checked { cargo build --release --locked } } finally { Pop-Location }
  Invoke-Checked { npx vite build --config vite.config.mjs --logLevel warn }
}
function Setup {
  Need node "Node.js 22.12 or later"
  Need cargo "Rust 1.88 or later (https://rustup.rs)"
  if (-not (Test-Path node_modules\electron)) { Invoke-Checked { npm ci --no-audit --no-fund } }
  # Electron 45 fetches its runtime lazily; fetch it now (checksum-verified, skipped if present).
  Invoke-Checked { node node_modules/electron/install.js }
  Build
  Invoke-Checked { node lab/lab.mjs fetch | Out-Null }
}
function Ready { (Test-Path $env:SFL_WORKER) -and (Test-Path dist\renderer) }

switch ($Command) {
  "setup" { Setup }
  "build" { Build }
  "lab" { node lab/lab.mjs start @Rest }
  "dev" {
    if (-not (Ready)) { Setup }
    $port = if ($env:SFL_LAB_PORT) { $env:SFL_LAB_PORT } else { "8554" }
    $lab = Start-Process -FilePath node -ArgumentList @("lab/lab.mjs", "start", "--cams", "4", "--port", $port) -NoNewWindow -PassThru
    try {
      $env:SFL_FFMPEG_ENGINE = (node -e 'import("./lab/labctl.mjs").then(m=>m.resolveRuntime()).then(r=>process.stdout.write(r.ffmpeg))')
      Start-Sleep -Seconds 4
      Invoke-Checked { npx electron . "--lab-port=$port" }
    } finally {
      if (-not $lab.HasExited) { taskkill /PID $lab.Id /T /F | Out-Null }
    }
  }
  "test" {
    if (-not (Ready)) { Setup }
    Push-Location worker; try { Invoke-Checked { cargo test --release --locked } } finally { Pop-Location }
    $unit = @(Get-ChildItem tests\unit -Filter *.test.* | ForEach-Object { $_.FullName })
    Invoke-Checked { node --test @unit }
    Invoke-Checked { node tests/e2e/smoke.mjs }
  }
  "benchmark" { Invoke-Checked { node bench/run.mjs @Rest } }
  default { throw "Usage: .\run.ps1 setup|build|dev|test|benchmark|lab" }
}
