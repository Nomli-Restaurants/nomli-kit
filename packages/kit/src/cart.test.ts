import { describe, expect, test } from "bun:test";
import { createCartStore } from "./cart.ts";
import { memoryStorage } from "./store.ts";
import { ITEM_ID, MOD_A } from "./test-helpers.tsx";

describe("cart store", () => {
  test("the cart stores only ids and quantities", () => {
    const storage = memoryStorage();
    const cart = createCartStore("demo", storage);
    cart.add({ itemId: ITEM_ID, qty: 1, modifierIds: [], price: 5 } as never);
    const raw = storage.getItem("nomli-kit:demo:cart") ?? "";
    expect(raw).not.toMatch(/price/);
    expect(Object.keys(cart.get().lines[0] ?? {}).sort()).toEqual(["itemId", "modifierIds", "qty"]);
  });

  test("the cart is kept per tenant", () => {
    const storage = memoryStorage();
    createCartStore("alpha", storage).add({ itemId: ITEM_ID, qty: 1, modifierIds: [] });
    expect(createCartStore("alpha", storage).get().lines).toHaveLength(1);
    expect(createCartStore("beta", storage).get().lines).toHaveLength(0);
  });

  test("a new cart holds no delivery or pickup choice until the visitor makes one", () => {
    const cart = createCartStore("demo", memoryStorage());
    cart.add({ itemId: ITEM_ID, qty: 1, modifierIds: [] });
    expect(cart.get().fulfillment).toBeNull();
    cart.setFulfillment("pickup");
    expect(cart.get().fulfillment).toBe("pickup");
  });

  test("identical lines stack", () => {
    const cart = createCartStore("demo", memoryStorage());
    cart.add({ itemId: ITEM_ID, qty: 1, modifierIds: [MOD_A] });
    cart.add({ itemId: ITEM_ID, qty: 2, modifierIds: [MOD_A] });
    expect(cart.get().lines).toEqual([{ itemId: ITEM_ID, qty: 3, modifierIds: [MOD_A] }]);
  });

  test("a quantity below one removes the line", () => {
    const cart = createCartStore("demo", memoryStorage());
    cart.add({ itemId: ITEM_ID, qty: 2, modifierIds: [] });
    cart.setQty(0, 5);
    expect(cart.get().lines[0]?.qty).toBe(5);
    cart.setQty(0, 0);
    expect(cart.get().lines).toEqual([]);
  });

  test("remove and clear", () => {
    const cart = createCartStore("demo", memoryStorage());
    cart.add({ itemId: ITEM_ID, qty: 1, modifierIds: [] });
    cart.add({ itemId: ITEM_ID, qty: 1, modifierIds: [MOD_A] });
    cart.remove(0);
    expect(cart.get().lines).toHaveLength(1);
    cart.clear();
    expect(cart.get().lines).toEqual([]);
  });

  test("a corrupt stored cart reads as empty", () => {
    const storage = memoryStorage();
    storage.setItem("nomli-kit:demo:cart", "{not json");
    expect(createCartStore("demo", storage).get().lines).toEqual([]);
  });

  test("a stored line with a bad id is dropped and a price is stripped", () => {
    const storage = memoryStorage();
    storage.setItem(
      "nomli-kit:demo:cart",
      JSON.stringify({
        lines: [
          { itemId: "nope", qty: 1, modifierIds: [] },
          { itemId: ITEM_ID, qty: 1, modifierIds: [], price: 9 },
        ],
      }),
    );
    expect(createCartStore("demo", storage).get().lines).toEqual([
      { itemId: ITEM_ID, qty: 1, modifierIds: [] },
    ]);
  });

  test("listeners hear every change", () => {
    const cart = createCartStore("demo", memoryStorage());
    let heard = 0;
    const off = cart.subscribe(() => {
      heard += 1;
    });
    cart.add({ itemId: ITEM_ID, qty: 1, modifierIds: [] });
    off();
    cart.clear();
    expect(heard).toBe(1);
  });
});
