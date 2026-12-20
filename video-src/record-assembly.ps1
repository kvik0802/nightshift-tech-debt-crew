Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32 {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
$targets = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Id -ne $PID }
foreach ($t in $targets) { [Win32]::ShowWindow($t.MainWindowHandle, 6) | Out-Null }
$term = Start-Process powershell -ArgumentList "-NoProfile", "-File", "C:\Users\vicky\nightshift-tech-debt-crew\video-src\record-terminal.ps1" -PassThru -WindowStyle Maximized
Start-Sleep -Seconds 3
[Win32]::SetForegroundWindow($term.MainWindowHandle) | Out-Null
$fgJob = Start-Job -ScriptBlock {
  param($termPid)
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32Fg {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
  while (Get-Process -Id $termPid -ErrorAction SilentlyContinue) {
    $p = Get-Process -Id $termPid -ErrorAction SilentlyContinue
    if ($p -and $p.MainWindowHandle -ne 0) { [Win32Fg]::SetForegroundWindow($p.MainWindowHandle) | Out-Null }
    Start-Sleep -Seconds 3
  }
} -ArgumentList $term.Id
ffmpeg -y -hide_banner -loglevel error -f gdigrab -framerate 15 -i desktop -t 300 -c:v libx264 -preset veryfast -pix_fmt yuv420p -crf 26 "C:\Users\vicky\nightshift-tech-debt-crew\video-src\seg-terminal-raw3.mp4"
Stop-Job $fgJob -ErrorAction SilentlyContinue
if (-not $term.HasExited) { Stop-Process -Id $term.Id -Force -ErrorAction SilentlyContinue }
foreach ($t in $targets) {
  $p = Get-Process -Id $t.Id -ErrorAction SilentlyContinue
  if ($p -and $p.MainWindowHandle -ne 0) { [Win32]::ShowWindow($p.MainWindowHandle, 9) | Out-Null }
}
Write-Output "recording done, windows restored"
