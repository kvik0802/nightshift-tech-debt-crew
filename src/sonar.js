// SonarQube Cloud scout (live mode). Enabled only when SONAR_TOKEN and
// SONAR_PROJECT_KEY are set; otherwise nightLoop uses the offline scanner.
export function sonarConfigured(env = process.env) {
  return Boolean(env.SONAR_TOKEN && env.SONAR_PROJECT_KEY);
}

async function sonarGet(path, env) {
  const host = env.SONAR_HOST || "https://sonarcloud.io";
  const response = await fetch(`${host}${path}`, {
    headers: { Authorization: `Bearer ${env.SONAR_TOKEN}` }
  });
  if (!response.ok) throw new Error(`SonarQube ${path} failed: HTTP ${response.status}`);
  return response.json();
}

export async function fetchSonarIssues(env = process.env) {
  const data = await sonarGet(
    `/api/issues/search?componentKeys=${encodeURIComponent(env.SONAR_PROJECT_KEY)}&resolved=false&types=CODE_SMELL&ps=100`,
    env
  );
  return (data.issues ?? []).map((issue) => {
    const file = (issue.component || "").split(":").slice(1).join(":");
    const nameMatch = /"(\w+)"/.exec(issue.message || "");
    return {
      key: issue.key,
      rule: issue.rule,
      file,
      line: issue.line ?? 0,
      name: nameMatch ? nameMatch[1] : "",
      message: issue.message
    };
  });
}

export async function fetchQualityGate(env = process.env) {
  const data = await sonarGet(
    `/api/qualitygates/project_status?projectKey=${encodeURIComponent(env.SONAR_PROJECT_KEY)}`,
    env
  );
  return data.projectStatus?.status ?? "UNKNOWN";
}
