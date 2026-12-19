# Nightshift crew watchdog (installed as Scheduled Task "NightshiftCrewWatchdog").
# If the night run's PID is dead but its deadline has not passed, restart it
# with --resume (checkpoint-safe). No-op while the run is alive or finished.
$root = Split-Path $PSScriptRoot -Parent
$pidFile = Join-Path $root "runs\night.pid"
if (-not (Test-Path $pidFile)) { exit 0 }
$info = Get-Content $pidFile -Raw | ConvertFrom-Json
if (Get-Process -Id $info.pid -ErrorAction SilentlyContinue) { exit 0 }
if ((Get-Date) -ge [datetime]$info.deadlineAt) {
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
  exit 0
}
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
Start-Process node -ArgumentList "src/nightLoop.js", "--resume" -WorkingDirectory $root `
  -RedirectStandardOutput (Join-Path $root "runs\watchdog-$stamp.log") `
  -RedirectStandardError (Join-Path $root "runs\watchdog-$stamp.err.log") -WindowStyle Hidden
