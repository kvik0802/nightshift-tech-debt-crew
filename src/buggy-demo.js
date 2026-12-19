// Demo seed: two real bugs for the Tirion fix recording.
// Bug 1 (logic): discount subtracts the percentage points as money.
// Bug 2 (async): missing await, so a Promise leaks into the string.
export function calculateDiscount(price, percent) {
  return price - (price * percent / 100);
}

async function getPrefix() {
  return "Hello";
}

export async function fetchGreeting(name) {
  const prefix = await getPrefix();
  return `${prefix}, ${name}!`;
}
