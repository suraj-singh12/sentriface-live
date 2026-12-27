# Sample Windows GPU engine utilisation for the Video Decode engine while the
# application runs. This is the platform telemetry used to show that hardware
# decoding is actually in use (SL-A01b). Read-only. No elevation needed.
param([int]$Seconds = 10, [string]$Out = "windows-gpu-telemetry.json")
$ErrorActionPreference = "Stop"
$result = [ordered]@{ collectedAt = (Get-Date).ToUniversalTime().ToString("o"); seconds = $Seconds; available = $false; samples = @(); adapters = @() }
try {
  $result.adapters = @(Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, AdapterRAM)
  $counter = "\GPU Engine(*engtype_VideoDecode)\Utilization Percentage"
  $data = Get-Counter -Counter $counter -SampleInterval 1 -MaxSamples $Seconds -ErrorAction Stop
  $result.available = $true
  foreach ($s in $data.CounterSamples) {
    $result.samples += [ordered]@{ instance = $s.InstanceName; value = [math]::Round($s.CookedValue, 2); time = $s.Timestamp.ToString("o") }
  }
} catch {
  $result.error = "Video Decode GPU engine counters are not available on this machine: $($_.Exception.Message)"
}
$result | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $Out -Encoding utf8
Write-Output "Wrote $Out (available=$($result.available))"
