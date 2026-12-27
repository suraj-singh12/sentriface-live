# Keep Windows from going to sleep while a long qualification test runs.
# Uses the documented temporary request SetThreadExecutionState(ES_CONTINUOUS |
# ES_SYSTEM_REQUIRED). It ends when this process ends, which happens when the
# qualification engine (ParentPid) exits. Power settings are not changed, the
# display may still turn off, and the screen lock is not affected.
param([int]$ParentPid = 0)
$ErrorActionPreference = "SilentlyContinue"
Add-Type -Namespace SentriFace -Name Power -MemberDefinition '[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
$ES_CONTINUOUS = [uint32]"0x80000000"
$ES_SYSTEM_REQUIRED = [uint32]"0x00000001"
[void][SentriFace.Power]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED)
while ($true) {
  if ($ParentPid -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Seconds 20
}
[void][SentriFace.Power]::SetThreadExecutionState($ES_CONTINUOUS)
