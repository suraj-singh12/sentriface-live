# Sample Windows GPU engine utilisation for the Video Decode engine while the
# application runs. This is the platform telemetry used to show that hardware
# decoding is actually in use (SL-A01b). Read-only. No elevation needed.
# Samples once a second in batches and rewrites the output after every batch, so
# the file is complete up to the last batch even if the sampler is stopped early.
# Instance names carry the process id (pid_<n>_...), which lets the evaluation
# count only SentriFace Live's own GPU process.
param([int]$Seconds = 10, [string]$Out = "windows-gpu-telemetry.json")
$ErrorActionPreference = "Stop"
$result = [ordered]@{ collectedAt = (Get-Date).ToUniversalTime().ToString("o"); seconds = $Seconds; available = $false; samples = @(); adapters = @() }
function Save { $result | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $Out -Encoding utf8 }
try {
  $result.adapters = @(Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, AdapterRAM)
  $counter = "\GPU Engine(*engtype_VideoDecode)\Utilization Percentage"
  $deadline = (Get-Date).AddSeconds($Seconds)
  Save
  while ((Get-Date) -lt $deadline) {
    $batch = [math]::Max(1, [math]::Min(5, [int][math]::Ceiling(($deadline - (Get-Date)).TotalSeconds)))
    $data = Get-Counter -Counter $counter -SampleInterval 1 -MaxSamples $batch -ErrorAction Stop
    $result.available = $true
    foreach ($s in $data.CounterSamples) {
      $result.samples += [ordered]@{ instance = $s.InstanceName; value = [math]::Round($s.CookedValue, 2); time = $s.Timestamp.ToUniversalTime().ToString("o") }
    }
    Save
  }
} catch {
  $result.error = "Video Decode GPU engine counters are not available on this machine: $($_.Exception.Message)"
}
Save
Write-Output "Wrote $Out (available=$($result.available), samples=$($result.samples.Count))"
