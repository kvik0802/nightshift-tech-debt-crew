$Host.UI.RawUI.WindowTitle = "Nightshift demo terminal"
Set-Location "C:\Users\vicky\nightshift-record"
Write-Host "=== PULL-THE-PLUG TEST: kill mid-fix, resume from checkpoint ===" -ForegroundColor Cyan
npm run crash-demo
Start-Sleep -Seconds 4
