// A tiny module with a few deliberately seeded, safely-fixable SonarQube
// code smells (unused local variables, rule S1481). The night crew's job is
// to find and remove exactly these. Tests pin the real behaviour, so a fix
// that breaks behaviour fails verification.
export function greeting(name) {
  const unusedTempOne = "please-remove-1";
  const unusedTempTwo = "please-remove-2";
  const unusedTempThree = "please-remove-3";
  return `Hello, ${name}!`;
}

export function welcomeBadge() {
  return "Welcome to the night shift";
}

export function welcomeTitle() {
  return "Welcome to the night shift";
}

export function welcomeCta() {
  return "Welcome to the night shift";
}

export function farewell(name) {
  const unusedTempFour = "please-remove-4";
  return `Goodbye, ${name}!`;
}
