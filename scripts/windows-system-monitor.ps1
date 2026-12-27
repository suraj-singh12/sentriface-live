# Whole-computer load on Windows, for telling SentriFace Live's own resource use
# apart from other load on the same PC during long qualification runs.
# Read-only, no elevation. One JSON line per sample on standard output.
# Aggregates only: total processor, available memory, commit, paging, GPU engine
# totals by engine type. No process names, window titles, users or paths. The one
# process check is a yes/no for the Chrome Remote Desktop host, because a remote
# session changes displays and graphics.
param([int]$IntervalSeconds = 15, [int]$GpuEvery = 2, [int]$ParentPid = 0)
$ErrorActionPreference = "SilentlyContinue"
Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
$counters = @("\Processor(_Total)\% Processor Time", "\Memory\Available MBytes", "\Memory\% Committed Bytes In Use", "\Memory\Pages Input/sec", "\Paging File(_Total)\% Usage")
$n = 0
while ($true) {
  # Never outlive the qualification engine that started this monitor.
  if ($ParentPid -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { exit 0 }
  $o = [ordered]@{ wall = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
  try {
    $data = Get-Counter -Counter $counters -ErrorAction SilentlyContinue
    foreach ($s in $data.CounterSamples) {
      $p = $s.Path.ToLowerInvariant()
      $v = [math]::Round($s.CookedValue, 2)
      if ($p -like "*% processor time") { $o.cpuPct = $v }
      elseif ($p -like "*available mbytes") { $o.availableMiB = $v }
      elseif ($p -like "*% committed bytes in use") { $o.commitPct = $v }
      elseif ($p -like "*pages input/sec") { $o.pagesInPerSec = $v }
      elseif ($p -like "*paging file(_total)*") { $o.pagingFilePct = $v }
    }
  } catch { $o.error = "counters" }
  if (($n % [math]::Max(1, $GpuEvery)) -eq 0) {
    try {
      $g = Get-Counter -Counter "\GPU Engine(*)\Utilization Percentage" -ErrorAction SilentlyContinue
      $by = @{}
      foreach ($s in $g.CounterSamples) {
        if ($s.InstanceName -match "engtype_([A-Za-z0-9]+)") { $k = $Matches[1]; $by[$k] = ($by[$k] + $s.CookedValue) }
      }
      $o.gpu3dPct = [math]::Round([math]::Min(100, [double]$by["3D"]), 1)
      $o.gpuVideoDecodePct = [math]::Round([math]::Min(100, [double]$by["VideoDecode"]), 1)
    } catch { }
  }
  try {
    $o.remoteSession = [System.Windows.Forms.SystemInformation]::TerminalServerSession
    $o.displays = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object { "$($_.Bounds.Width)x$($_.Bounds.Height)" }) -join ","
  } catch { }
  $o.remoteDesktopHost = [bool](Get-Process -Name "remoting_host" -ErrorAction SilentlyContinue)
  try { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush() } catch { exit 0 }
  $n += 1
  Start-Sleep -Seconds $IntervalSeconds
}
