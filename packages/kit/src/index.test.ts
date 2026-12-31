import { describe, expect, test } from "bun:test";
import * as kit from "./index.ts";

describe("public exports", () => {
  test("every component is exported", () => {
    for (const name of [
      "AddToCart",
      "BranchPicker",
      "CartDrawer",
      "CheckoutButton",
      "Image",
      "Item",
      "Menu",
      "PoweredBy",
      "Price",
      "Seo",
    ]) {
      expect({ name, type: typeof (kit as Record<string, unknown>)[name] }).toEqual({
        name,
        type: "function",
      });
    }
  });
});
