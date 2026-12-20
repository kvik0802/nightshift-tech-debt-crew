// A tiny module with a few deliberately seeded, safely-fixable SonarQube
// code smells (unused local variables, rule S1481). The night crew's job is
// to find and remove exactly these. Tests pin the real behaviour, so a fix
// that breaks behaviour fails verification.
export function greeting(name) {
  return `Hello, ${name}!`;
}

const WELCOME_MSG = "Welcome to the night shift";

export function welcomeBadge() {
  return WELCOME_MSG;
}

export function welcomeTitle() {
  return WELCOME_MSG;
}

export function welcomeCta() {
  return WELCOME_MSG;
}

export function farewell(name) {
  return `Goodbye, ${name}!`;
}
