const DUPLICATED_LITERAL = "Welcome to the night shift";
// A tiny module with a few deliberately seeded, safely-fixable SonarQube
// code smells (unused local variables, rule S1481). The night crew's job is
// to find and remove exactly these. Tests pin the real behaviour, so a fix
// that breaks behaviour fails verification.
export function greeting(name) {
  return `Hello, ${name}!`;
}

export function welcomeBadge() {
  return DUPLICATED_LITERAL;
}

export function welcomeTitle() {
  return DUPLICATED_LITERAL;
}

export function welcomeCta() {
  return DUPLICATED_LITERAL;
}

export function farewell(name) {
  return `Goodbye, ${name}!`;
}
