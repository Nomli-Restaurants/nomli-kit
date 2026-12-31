import { describe, expect, test } from "bun:test";
import type { StorefrontClient } from "@nomli/storefront-api";
import { startCheckout } from "./checkout.ts";
import { BRANCH_A, ITEM_ID } from "./test-helpers.tsx";

const lines = [{ itemId: ITEM_ID, qty: 1, modifierIds: [] }];
const clientFor = (url: string, seen: unknown[] = []) =>
  ({
    handoff: async (cart: unknown) => {
      seen.push(cart);
      return { url };
    },
  }) as unknown as StorefrontClient;

describe("startCheckout", () => {
  test("posts the cart then navigates", async () => {
    const seen: unknown[] = [];
    const to: string[] = [];
    await startCheckout(
      clientFor("https://order.example.test/h", seen),
      { branchId: BRANCH_A, lines },
      "delivery",
      (u) => void to.push(u),
    );
    expect(seen).toEqual([{ branchId: BRANCH_A, fulfillment: "delivery", lines }]);
    expect(to).toEqual(["https://order.example.test/h"]);
  });

  test("refuses a handoff url that is not http", async () => {
    const to: string[] = [];
    await expect(
      startCheckout(
        clientFor("javascript:alert(1)"),
        { branchId: BRANCH_A, lines },
        "pickup",
        (u) => void to.push(u),
      ),
    ).rejects.toThrow();
    expect(to).toEqual([]);
  });

  test("refuses without a branch or lines", async () => {
    const c = clientFor("https://o.test/h");
    await expect(startCheckout(c, { branchId: null, lines }, "pickup", () => {})).rejects.toThrow();
    await expect(
      startCheckout(c, { branchId: BRANCH_A, lines: [] }, "pickup", () => {}),
    ).rejects.toThrow();
  });
});
