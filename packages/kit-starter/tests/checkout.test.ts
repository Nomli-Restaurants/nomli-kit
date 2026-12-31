import { expect, test } from "bun:test";

const shell = await Bun.file(new URL("../app/shell.tsx", import.meta.url)).text();

test("the header checkout button takes the cart's delivery or pickup choice", () => {
  expect(shell.match(/<CheckoutButton\b[^>]*>/g)).toEqual(["<CheckoutButton />"]);
});

test("the header shows the delivery or pickup choice before its checkout button", () => {
  expect(shell).toMatch(/<FulfillmentPicker \/>\s*<CheckoutButton\b/);
});
