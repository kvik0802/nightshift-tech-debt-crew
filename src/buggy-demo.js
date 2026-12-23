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
