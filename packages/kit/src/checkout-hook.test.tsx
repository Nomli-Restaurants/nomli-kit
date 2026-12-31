import { afterEach, describe, expect, test } from "bun:test";
import { act } from "@testing-library/react";
import { useBranches, useCart, useCheckout } from "./hooks.ts";
import { BRANCH_A, branch, fakeApi, ITEM_ID, mount, waitFor } from "./test-helpers.tsx";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("useCheckout", () => {
  test("checkout posts the cart and navigates to the handoff url", async () => {
    const api = fakeApi({
      branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
      "cart/quote": () => ({ status: 500, body: {} }),
      "checkout/handoff": () => ({ body: { url: "https://order.example.test/h?hv=1" } }),
    });
    api.install();
    const assigned: string[] = [];
    const original = window.location.assign;
    Object.defineProperty(window.location, "assign", {
      configurable: true,
      value: (u: string) => void assigned.push(u),
    });
    try {
      const { result } = mount(() => ({
        cart: useCart(),
        checkout: useCheckout(),
        branches: useBranches(),
      }));
      act(() => result.current.cart.add({ itemId: ITEM_ID, qty: 2, modifierIds: [] }));
      await waitFor(() => result.current.branches.data);
      await waitFor(() => result.current.cart.lines.length === 1);
      await act(async () => {
        await result.current.checkout.start("delivery");
      });
      const post = api.calls.find((c) => c.url.pathname.endsWith("/checkout/handoff"));
      expect(post?.method).toBe("POST");
      expect(post?.body).toEqual({
        branchId: BRANCH_A,
        fulfillment: "delivery",
        lines: [{ itemId: ITEM_ID, qty: 2, modifierIds: [] }],
      });
      expect(assigned).toEqual(["https://order.example.test/h?hv=1"]);
    } finally {
      Object.defineProperty(window.location, "assign", { configurable: true, value: original });
    }
  });
});
