import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent } from "@testing-library/react";
import { QUOTE_DEBOUNCE_MS, useCart } from "../hooks.ts";
import { memoryStorage } from "../store.ts";
import {
  BRANCH_A,
  branch,
  cartKey,
  fakeApi,
  ITEM_ID,
  quoteBody,
  type Reply,
  renderIn,
  sleep,
  waitFor,
} from "../test-helpers.tsx";
import { CheckoutButton } from "./CheckoutButton.tsx";
import { FulfillmentPicker } from "./FulfillmentPicker.tsx";

const realFetch = globalThis.fetch;
const realAssign = window.location.assign;
afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  Object.defineProperty(window.location, "assign", { configurable: true, value: realAssign });
});

function Quoted() {
  const { quote } = useCart();
  return quote.error ? <p role="alert">{quote.error.message}</p> : null;
}

const lines = [{ itemId: ITEM_ID, qty: 1, modifierIds: [] }];

function show(
  offered: string[],
  stored: Record<string, unknown> = { lines },
  branches?: () => Promise<Reply> | Reply,
) {
  const api = fakeApi({
    branches:
      branches ?? (() => ({ body: { branches: [{ ...branch(BRANCH_A), fulfillment: offered }] } })),
    "cart/quote": () => ({ body: quoteBody() }),
    "checkout/handoff": () => ({ body: { url: "https://order.example.test/h?hv=1" } }),
  });
  api.install();
  Object.defineProperty(window.location, "assign", { configurable: true, value: () => {} });
  const storage = memoryStorage() as Storage;
  storage.setItem(cartKey, JSON.stringify(stored));
  if (branches) storage.setItem("nomli-kit:demo:branch", JSON.stringify(BRANCH_A));
  const { container, unmount } = renderIn(
    <>
      <FulfillmentPicker className="mine" />
      <CheckoutButton />
      <Quoted />
    </>,
    { storage },
  );
  const radios = () => [...container.querySelectorAll<HTMLInputElement>("input")];
  const names = () => radios().map((r) => `${r.closest("label")?.textContent}:${r.checked}`);
  const handedOff = async () => {
    const button = await waitFor(() =>
      container.querySelector<HTMLButtonElement>('[data-nomli-part="checkout"]:not([disabled])'),
    );
    fireEvent.click(button);
    const post = await waitFor(() => api.calls.find((c) => c.url.pathname.endsWith("/handoff")));
    return (post.body as { fulfillment: string }).fulfillment;
  };
  const button = () => container.querySelector<HTMLButtonElement>('[data-nomli-part="checkout"]');
  return { api, container, unmount, radios, names, handedOff, button };
}

describe("FulfillmentPicker", () => {
  test("before a choice, delivery is selected and handed off", async () => {
    const view = show(["pickup", "delivery"]);
    await waitFor(() => view.radios().length === 2);
    expect(view.names()).toEqual(["Delivery:true", "Pickup:false"]);
    expect(await view.handedOff()).toBe("delivery");
  });

  test("the visitor's choice is handed off", async () => {
    const view = show(["pickup", "delivery"]);
    await waitFor(() => view.radios().length === 2);
    fireEvent.click(view.radios()[1] as HTMLInputElement);
    expect(view.names()).toEqual(["Delivery:false", "Pickup:true"]);
    expect(await view.handedOff()).toBe("pickup");
  });

  test("a branch that only does pickup offers and hands off pickup", async () => {
    const view = show(["pickup"], { lines, fulfillment: "delivery" });
    await waitFor(() => view.radios().length === 1);
    expect(view.names()).toEqual(["Pickup:true"]);
    expect(await view.handedOff()).toBe("pickup");
  });

  test("a stored branch waits for what it offers before a quote or checkout", async () => {
    let answer = (_: Reply) => {};
    const slow = new Promise<Reply>((resolve) => {
      answer = resolve;
    });
    const view = show([], { lines }, () => slow);
    await sleep(QUOTE_DEBOUNCE_MS + 50);
    expect(view.button()?.disabled).toBe(true);
    expect(view.api.calls.some((c) => c.url.pathname.endsWith("/cart/quote"))).toBe(false);
    answer({ body: { branches: [{ ...branch(BRANCH_A), fulfillment: ["pickup"] }] } });
    await waitFor(() => view.radios().length === 1);
    expect(await view.handedOff()).toBe("pickup");
  });

  test("when branches fail, only a choice made earlier can check out", async () => {
    const down = () => ({ status: 503, body: { code: "x", title: "down" } });
    const none = show([], { lines }, down);
    await waitFor(() => none.container.querySelector('[role="alert"]'));
    expect(none.button()?.disabled).toBe(true);
    none.unmount();
    const made = show([], { lines, fulfillment: "pickup" }, down);
    expect(await made.handedOff()).toBe("pickup");
  });

  test("a branch that offers neither says so", async () => {
    const view = show([]);
    const note = await waitFor(() => view.container.querySelector('[role="status"]'));
    expect(note.textContent).toBe("This branch takes no online orders.");
    expect(view.button()?.disabled).toBe(true);
  });

  test("the group has a name and takes a class", async () => {
    const { container } = show(["pickup", "delivery"]);
    const group = await waitFor(() => container.querySelector("fieldset.mine"));
    expect(group.querySelector("legend")?.textContent).toBe("Delivery or pickup");
  });
});
