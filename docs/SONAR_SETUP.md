# 🔭 SonarQube Cloud setup (10 minutes, one time)

Goal: `main` branch passes the Quality Gate, and the project URL goes into your submission.

## Steps

1. Go to https://sonarcloud.io and **Log in with GitHub** (account `kvik0802`).
2. Click **+** (top right) → **Analyze new project** → choose GitHub → select repo **`nightshift-tech-debt-crew`** → **Set up**.
   - If asked for analysis method, pick **Automatic Analysis** (no CI file needed).
3. Wait for the first scan to finish (usually 1–3 minutes). You should see the
   seeded unused-variable issues from `src/greeting.js` (rule `javascript:S1481`) —
   that's the crew's night work. The gate may show **Failed** until those are fixed
   and merged; that's expected at this stage.
4. Get your **Project Key** and **Organization Key**: open the project →
   **Settings → General Settings**, or read them from the project URL
   (`https://sonarcloud.io/projects/<project-key>`).
5. Create a token: avatar (top right) → **My Account → Security → Generate Token**
   (name: `nightshift`, expiry: e.g. 30 days). **Copy it immediately** — shown once.
6. In the project folder on your PC create `.env` from the template and fill it:

   ```powershell
   cd C:\Users\vicky\nightshift-tech-debt-crew
   Copy-Item .env.example .env
   notepad .env
   ```

   ```ini
   SONAR_HOST=https://sonarcloud.io
   SONAR_TOKEN=<paste token here>
   SONAR_PROJECT_KEY=<paste project key here>
   ```

   ⚠️ `.env` is git-ignored — never commit it, never paste the token in chat.

7. Tell me: **"sonar done"** + the project URL (public, safe to share).
   I'll verify the gate status and switch the crew to live mode.

## After the night run
Fixes land on `main`, push, SonarQube re-analyzes. Gate must show **Passed** ✅
before you submit. Paste the project link in the README TODO + submission form.
