import { afterEach, describe, expect, test } from "bun:test";
import { fireEvent } from "@testing-library/react";
import { memoryStorage } from "../store.ts";
import {
  BRANCH_A,
  branch,
  cartKey,
  fakeApi,
  ITEM_ID,
  renderIn,
  sleep,
  waitFor,
} from "../test-helpers.tsx";
import { CheckoutButton } from "./CheckoutButton.tsx";

const realFetch = globalThis.fetch;
const realAssign = window.location.assign;
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.defineProperty(window.location, "assign", { configurable: true, value: realAssign });
});

const stored = () => {
  const storage = memoryStorage();
  storage.setItem(
    cartKey,
    JSON.stringify({
      lines: [{ itemId: ITEM_ID, qty: 1, modifierIds: [] }],
      fulfillment: "pickup",
    }),
  );
  return storage as Storage;
};

describe("CheckoutButton", () => {
  test("CheckoutButton calls checkout and navigates to the handoff url", async () => {
    const api = fakeApi({
      branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
      "checkout/handoff": () => ({ body: { url: "https://order.example.test/h?hv=1" } }),
    });
    api.install();
    const assigned: string[] = [];
    Object.defineProperty(window.location, "assign", {
      configurable: true,
      value: (u: string) => void assigned.push(u),
    });
    const { container } = renderIn(<CheckoutButton fulfillment="delivery" />, {
      storage: stored(),
    });
    const button = await waitFor(() => {
      const b = container.querySelector<HTMLButtonElement>("button");
      return b && !b.disabled ? b : null;
    });
    fireEvent.click(button);
    await waitFor(() => assigned.length === 1);
    expect(assigned).toEqual(["https://order.example.test/h?hv=1"]);
    const post = api.calls.find((c) => c.url.pathname.endsWith("/checkout/handoff"));
    expect((post?.body as { fulfillment: string }).fulfillment).toBe("delivery");
  });

  test("the button works again when Back restores the page", async () => {
    fakeApi({
      branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
      "checkout/handoff": () => ({ body: { url: "https://order.example.test/h?hv=1" } }),
    }).install();
    const assigned: string[] = [];
    Object.defineProperty(window.location, "assign", {
      configurable: true,
      value: (u: string) => void assigned.push(u),
    });
    const { container } = renderIn(<CheckoutButton fulfillment="pickup" />, { storage: stored() });
    const button = await waitFor(() => {
      const b = container.querySelector<HTMLButtonElement>("button");
      return b && !b.disabled ? b : null;
    });
    fireEvent.click(button);
    await waitFor(() => assigned.length === 1);
    const show = (persisted: boolean) =>
      fireEvent(window, Object.assign(new Event("pageshow"), { persisted }));
    show(false);
    expect(button.disabled).toBe(true);
    show(true);
    expect(button.disabled).toBe(false);
  });

  test("a failed handoff shows an alert and re-enables the button", async () => {
    fakeApi({
      branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
      "checkout/handoff": () => ({ status: 500, body: { code: "x", title: "boom" } }),
    }).install();
    const { container } = renderIn(<CheckoutButton fulfillment="pickup" />, { storage: stored() });
    const button = await waitFor(() => {
      const b = container.querySelector<HTMLButtonElement>("button");
      return b && !b.disabled ? b : null;
    });
    fireEvent.click(button);
    await waitFor(() => container.querySelector('[role="alert"]'));
    expect(container.querySelector<HTMLButtonElement>("button")?.disabled).toBe(false);
  });

  test("an empty cart disables the button even once a branch is known", async () => {
    const api = fakeApi({ branches: () => ({ body: { branches: [branch(BRANCH_A)] } }) });
    api.install();
    const { container } = renderIn(<CheckoutButton fulfillment="pickup" />);
    await waitFor(() => api.calls.length > 0);
    await sleep(30);
    expect(container.querySelector<HTMLButtonElement>("button")?.disabled).toBe(true);
  });
});
