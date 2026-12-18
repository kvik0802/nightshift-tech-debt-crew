# 🎬 Demo video script — max 3:00

Record in this order. Use the **dashboard** (browser) as the main screen — it reads
clearer than a terminal. Keep a small terminal beside it for commands.

Setup before recording (2 terminals):
```powershell
cd C:\Users\vicky\nightshift-tech-debt-crew
npm run dashboard        # terminal 1 → browser http://localhost:3000
npm run demo             # terminal 2 (only when recording the agents section)
```

| Time | Screen | Say (approx.) |
|---|---|---|
| 0:00–0:15 | Repo README + dashboard | "Nightshift Tech-Debt Crew. While you sleep, Omega agents find SonarQube issues, fix them with Tirion, verify, and leave a morning report." |
| 0:15–0:45 | Tirion window (sped-up clip of your Tirion session) | "I built this with Tirion. It planned, wrote the scanner/fixer, and its SonarQube checks kept the code honest." |
| 0:45–1:20 | Dashboard + terminal `npm run demo` | "Scout reads Sonar issues. Fixer hands the fix to Tirion headlessly. Verifier re-scans. Watch the cards light up." |
| 1:20–1:40 | SonarQube Cloud tab | "Here's the project. Gate: [Passing/Pending]. Issues the crew fixed are visible in the history." |
| 1:40–2:15 | Terminal `npm run crash-demo` | "Pull-the-plug: killed mid-fix. It resumes from the Omega checkpoint — scout ran once, fix applied exactly once." |
| 2:15–2:45 | Dashboard morning report panel | "7 AM: honest report — what got fixed, what was parked for a human, and the confession corner. Nothing merged unattended." |
| 2:45–3:00 | Dashboard + repo link | "Built with Tirion, run on Omega. Link in the README. Thanks!" |

Tips:
- Zoom browser to 125–150% so text is readable on mobile.
- If live Sonar mode is on, say which issues came from SonarQube Cloud (vs offline demo scan).
- Show `runs/nightshift.log` first/last timestamps to prove the 6-hour run (scroll, timelapse is fine — the log is the evidence, not the video).
- Cut mistakes; re-record sections, don't restart everything.
