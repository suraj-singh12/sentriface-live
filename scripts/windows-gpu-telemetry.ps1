# Sample Windows GPU engine utilisation for the Video Decode engine while the
# application runs. This is the platform telemetry used to show that hardware
# decoding is actually in use (SL-A01b). Read-only. No elevation needed.
# Instance names carry the process id (pid_<n>_...), which lets the evaluation
# count only SentriFace Live's own GPU process.
#
# Long steps (one hour, 24 hours): only samples with decode activity are kept, and
# they are appended to "<Out>.samples.jsonl" batch by batch, so the cost per batch
# stays constant. (Before: every sample was kept and the whole file was rewritten
# every five seconds, which grows without bound over a day.) The JSON file holds
# the header and the running counts and is complete up to the last batch.
param([int]$Seconds = 10, [string]$Out = "windows-gpu-telemetry.json", [int]$ParentPid = 0)
$ErrorActionPreference = "Stop"
$samplesFile = "$Out.samples.jsonl"
$result = [ordered]@{ collectedAt = (Get-Date).ToUniversalTime().ToString("o"); seconds = $Seconds; available = $false; format = 2;
  samplesFile = (Split-Path -Leaf $samplesFile); samplesTotal = 0; samplesActive = 0; adapters = @() }
function Save { $result | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $Out -Encoding utf8 }
try {
  if (Test-Path -LiteralPath $samplesFile) { Remove-Item -LiteralPath $samplesFile -Force }
  $result.adapters = @(Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, AdapterRAM)
  $counter = "\GPU Engine(*engtype_VideoDecode)\Utilization Percentage"
  $deadline = (Get-Date).AddSeconds($Seconds)
  Save
  while ((Get-Date) -lt $deadline) {
    # Never outlive the qualification engine (a crashed engine would otherwise leave it running for hours).
    if ($ParentPid -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { break }
    $batch = [math]::Max(1, [math]::Min(5, [int][math]::Ceiling(($deadline - (Get-Date)).TotalSeconds)))
    $data = Get-Counter -Counter $counter -SampleInterval 1 -MaxSamples $batch -ErrorAction Stop
    $result.available = $true
    $lines = New-Object System.Collections.Generic.List[string]
    foreach ($s in $data.CounterSamples) {
      $result.samplesTotal += 1
      if ($s.CookedValue -gt 0) {
        $result.samplesActive += 1
        $lines.Add((@{ instance = $s.InstanceName; value = [math]::Round($s.CookedValue, 2); time = $s.Timestamp.ToUniversalTime().ToString("o") } | ConvertTo-Json -Compress))
      }
    }
    if ($lines.Count) { Add-Content -LiteralPath $samplesFile -Value $lines -Encoding utf8 }
    Save
  }
} catch {
  $result.error = "Video Decode GPU engine counters are not available on this machine: $($_.Exception.Message)"
}
Save
Write-Output "Wrote $Out (available=$($result.available), samples=$($result.samplesTotal), active=$($result.samplesActive))"
