import { describe, expect, test } from "bun:test";
import { CartInput, Image, Item } from "./schemas.ts";

const id = () => crypto.randomUUID();
const money = { amountMinor: 1200, currency: "PKR", formatted: "Rs 12.00" };

describe("storefront schemas", () => {
  test("CartInput refuses an unknown key", () => {
    const cart = {
      branchId: id(),
      fulfillment: "pickup",
      lines: [{ itemId: id(), qty: 1 }],
      tip: 100,
    };
    expect(CartInput.safeParse(cart).success).toBe(false);
  });

  test("a cart line refuses an unknown key", () => {
    const cart = {
      branchId: id(),
      fulfillment: "pickup",
      lines: [{ itemId: id(), qty: 1, price: 1 }],
    };
    expect(CartInput.safeParse(cart).success).toBe(false);
  });

  test("CartInput refuses dine_in", () => {
    const cart = { branchId: id(), fulfillment: "dine_in", lines: [{ itemId: id(), qty: 1 }] };
    expect(CartInput.safeParse(cart).success).toBe(false);
  });

  test("Image.transformUrl carries the width placeholder", () => {
    const base = { url: "https://cdn.example.com/a.jpg", thumbnailUrl: null, focal: "center" };
    expect(Image.safeParse({ ...base, transformUrl: "/i/a?w={width}" }).success).toBe(true);
    expect(Image.safeParse({ ...base, transformUrl: "/i/a?w=400" }).success).toBe(false);
  });

  test("Image.transformUrl may be null", () => {
    const image = {
      url: "https://cdn.example.com/a.jpg",
      thumbnailUrl: null,
      transformUrl: null,
      focal: "top",
    };
    expect(Image.safeParse(image).success).toBe(true);
  });

  test("Item parses an unavailable item with null price and modifier groups", () => {
    const item = {
      id: id(),
      slug: "tea",
      name: "Tea",
      description: null,
      price: null,
      compareAt: null,
      badges: [],
      image: null,
      hasModifiers: false,
      available: false,
      modifierGroups: null,
    };
    expect(Item.safeParse(item).success).toBe(true);
    expect(Item.safeParse({ ...item, price: money }).success).toBe(true);
  });

  test("response schemas tolerate an added field", () => {
    const image = {
      url: "https://cdn.example.com/a.jpg",
      thumbnailUrl: null,
      transformUrl: null,
      focal: "center",
      blurhash: "x",
    };
    expect(Image.safeParse(image).success).toBe(true);
  });
});
