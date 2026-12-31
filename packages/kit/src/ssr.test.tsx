import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { useCart } from "./hooks.ts";
import { NomliProvider } from "./provider.tsx";
import { memoryStorage } from "./store.ts";
import { ITEM_ID, KEY } from "./test-helpers.tsx";

function Count() {
  return <p>lines:{useCart().lines.length}</p>;
}

describe("server rendering", () => {
  test("the server render ignores a stored cart", () => {
    const storage = memoryStorage();
    storage.setItem(
      "nomli-kit:demo:cart",
      JSON.stringify({ lines: [{ itemId: ITEM_ID, qty: 1, modifierIds: [] }] }),
    );
    const html = renderToString(
      <NomliProvider publishableKey={KEY} tenant="demo" storage={storage}>
        <Count />
      </NomliProvider>,
    );
    expect(html).toContain("lines:<!-- -->0");
  });
});
