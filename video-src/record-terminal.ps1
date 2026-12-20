$Host.UI.RawUI.WindowTitle = "Nightshift demo terminal"
Set-Location "C:\Users\vicky\nightshift-record"
Write-Host "=== PULL-THE-PLUG TEST: kill mid-fix, resume from checkpoint ===" -ForegroundColor Cyan
npm run crash-demo
Start-Sleep -Seconds 3
Write-Host "`n=== TIRION FIXES TWO REAL BUGS (logic + async) ===" -ForegroundColor Cyan
& "C:\Users\vicky\AppData\Local\Programs\tirion\tirion.exe" --access workspace --prompt "Fix both bugs in src/buggy-demo.js so that node --test test/buggy-demo.test.js passes. Bug 1: calculateDiscount subtracts the percentage as a flat amount instead of a proportion of price. Bug 2: fetchGreeting misses an await so a Promise leaks into the greeting string. Do not change any test. Do not commit, do not push, do not run git commands. Run the test file to verify, then stop."
Start-Sleep -Seconds 4
