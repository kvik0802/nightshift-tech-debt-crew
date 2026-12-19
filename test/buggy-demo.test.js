import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateDiscount, fetchGreeting } from "../src/buggy-demo.js";

test("discount is a percentage of the price, not a flat amount", () => {
  assert.equal(calculateDiscount(1000, 10), 900);
  assert.equal(calculateDiscount(250, 20), 200);
});

test("greeting awaits the async prefix", async () => {
  assert.equal(await fetchGreeting("Ada"), "Hello, Ada!");
});
