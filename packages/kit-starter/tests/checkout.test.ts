import { expect, test } from "bun:test";
import { checkoutFulfillment } from "../app/checkout";

test("the header checkout hands off the cart's fulfillment", () => {
  expect(checkoutFulfillment({ fulfillment: "delivery" })).toBe("delivery");
  expect(checkoutFulfillment({ fulfillment: "pickup" })).toBe("pickup");
});

test("the header checkout button takes its fulfillment from the cart", async () => {
  const shell = await Bun.file(new URL("../app/shell.tsx", import.meta.url)).text();
  const buttons = shell.match(/<CheckoutButton\b[^>]*>/g) ?? [];
  expect(buttons.length).toBeGreaterThan(0);
  for (const b of buttons) expect(b).toContain("fulfillment={checkoutFulfillment(cart)}");
});
