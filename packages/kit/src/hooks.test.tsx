import { afterEach, describe, expect, test } from "bun:test";
import { act } from "@testing-library/react";
import { QUOTE_DEBOUNCE_MS, useBranch, useBranches, useCart, useMenu } from "./hooks.ts";
import { memoryStorage } from "./store.ts";
import {
  BRANCH_A,
  BRANCH_B,
  branch,
  fakeApi,
  ITEM_ID,
  mount,
  quoteBody,
  sleep,
  waitFor,
} from "./test-helpers.tsx";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const branches = { body: { branches: [branch(BRANCH_A), branch(BRANCH_B)] } };
const menuFor = (call: { url: URL }) => ({
  body: { branchId: call.url.searchParams.get("branchId"), categories: [] },
});
const line = { itemId: ITEM_ID, qty: 1, modifierIds: [] };

describe("useMenu", () => {
  test("useMenu reads the selected branch", async () => {
    const api = fakeApi({ branches: () => branches, menu: menuFor });
    api.install();
    const storage = memoryStorage();
    storage.setItem("nomli-kit:demo:branch", JSON.stringify(BRANCH_B));
    const { result } = mount(() => useMenu(), { storage: storage as Storage });
    await waitFor(() => result.current.data);
    expect(result.current.data?.branchId).toBe(BRANCH_B);
    expect(
      api.calls
        .filter((c) => c.url.pathname.endsWith("/menu"))
        .every((c) => c.url.searchParams.get("branchId") === BRANCH_B),
    ).toBe(true);
  });

  test("with no stored choice the first branch is used", async () => {
    fakeApi({ branches: () => branches, menu: menuFor }).install();
    const { result } = mount(() => useMenu());
    await waitFor(() => result.current.data);
    expect(result.current.data?.branchId).toBe(BRANCH_A);
  });

  test("a stored branch the shop no longer has falls back to the first", async () => {
    fakeApi({ branches: () => branches, menu: menuFor }).install();
    const storage = memoryStorage();
    storage.setItem(
      "nomli-kit:demo:branch",
      JSON.stringify("99999999-9999-4999-8999-999999999999"),
    );
    const { result } = mount(() => useMenu(), { storage: storage as Storage });
    await waitFor(() => result.current.data?.branchId === BRANCH_A);
  });

  test("an explicit branchId wins over the selection", async () => {
    fakeApi({ branches: () => branches, menu: menuFor }).install();
    const { result } = mount(() => useMenu({ branchId: BRANCH_B }));
    await waitFor(() => result.current.data);
    expect(result.current.data?.branchId).toBe(BRANCH_B);
  });
});

describe("stale responses", () => {
  test("a late reply for a previous branch is ignored", async () => {
    let releaseA: (() => void) | undefined;
    fakeApi({
      branches: () => branches,
      menu: (call) => {
        const id = call.url.searchParams.get("branchId");
        if (id !== BRANCH_A) return menuFor(call);
        return new Promise((resolve) => {
          releaseA = () => resolve(menuFor(call));
        });
      },
    }).install();
    const { result, rerender } = mount(({ id }: { id: string }) => useMenu({ branchId: id }), {
      props: { id: BRANCH_A },
    });
    await waitFor(() => releaseA);
    rerender({ id: BRANCH_B });
    await waitFor(() => result.current.data?.branchId === BRANCH_B);
    await act(async () => releaseA?.());
    await sleep(20);
    expect(result.current.data?.branchId).toBe(BRANCH_B);
  });
});

describe("useBranch", () => {
  test("select persists per tenant and switches the branch", async () => {
    fakeApi({
      branches: () => branches,
      [`branches/${BRANCH_B}`]: () => ({
        body: { ...branch(BRANCH_B), operatingHours: [], deliveryEtaMinutes: null, delivery: null },
      }),
      [`branches/${BRANCH_A}`]: () => ({
        body: { ...branch(BRANCH_A), operatingHours: [], deliveryEtaMinutes: null, delivery: null },
      }),
    }).install();
    const storage = memoryStorage();
    const { result } = mount(() => useBranch(), { storage: storage as Storage });
    await waitFor(() => result.current.branch?.id === BRANCH_A);
    act(() => result.current.select(BRANCH_B));
    await waitFor(() => result.current.branch?.id === BRANCH_B);
    expect(storage.getItem("nomli-kit:demo:branch")).toBe(JSON.stringify(BRANCH_B));
    expect(storage.getItem("nomli-kit:other:branch")).toBeNull();
  });
});

describe("useCart", () => {
  const quoteApi = (
    onQuote: (
      n: number,
    ) => Promise<{ body: unknown; status?: number }> | { body: unknown; status?: number },
  ) => {
    let n = 0;
    return fakeApi({
      branches: () => branches,
      "cart/quote": () => {
        n += 1;
        return onQuote(n);
      },
    });
  };

  test("the quote refetches after a change and keeps the old one meanwhile", async () => {
    let release: (() => void) | undefined;
    const api = quoteApi((n) =>
      n === 1
        ? { body: quoteBody({ total: { amountMinor: 100, currency: "PKR", formatted: "first" } }) }
        : new Promise((resolve) => {
            release = () =>
              resolve({
                body: quoteBody({
                  total: { amountMinor: 200, currency: "PKR", formatted: "second" },
                }),
              });
          }),
    );
    api.install();
    const { result } = mount(() => useCart());
    act(() => result.current.add(line));
    await waitFor(() => result.current.quote.data?.total.formatted === "first");
    act(() => result.current.setQty(0, 3));
    await waitFor(() => release);
    expect(result.current.quote.loading).toBe(true);
    expect(result.current.quote.data?.total.formatted).toBe("first");
    act(() => release?.());
    await waitFor(() => result.current.quote.data?.total.formatted === "second");
    expect(result.current.quote.loading).toBe(false);
  });

  test("rapid changes send one quote request", async () => {
    const api = quoteApi(() => ({ body: quoteBody() }));
    api.install();
    const { result } = mount(() => ({ cart: useCart(), branches: useBranches() }));
    await waitFor(() => result.current.branches.data);
    act(() => result.current.cart.add(line));
    act(() => result.current.cart.setQty(0, 2));
    act(() => result.current.cart.setQty(0, 3));
    await waitFor(() => result.current.cart.quote.data);
    await sleep(QUOTE_DEBOUNCE_MS + 50);
    const quotes = api.calls.filter((c) => c.url.pathname.endsWith("/cart/quote"));
    expect(quotes).toHaveLength(1);
    expect((quotes[0]?.body as { lines: { qty: number }[] }).lines[0]?.qty).toBe(3);
  });

  test("the quote request carries ids and quantities only", async () => {
    const api = quoteApi(() => ({ body: quoteBody() }));
    api.install();
    const { result } = mount(() => useCart());
    act(() => result.current.add({ ...line, price: 1 } as never));
    await waitFor(() => result.current.quote.data);
    const body = api.calls.find((c) => c.url.pathname.endsWith("/cart/quote"))?.body;
    expect(body).toEqual({ branchId: BRANCH_A, fulfillment: "delivery", lines: [line] });
  });

  test("an empty cart sends no quote request", async () => {
    const api = quoteApi(() => ({ body: quoteBody() }));
    api.install();
    const { result } = mount(() => ({ cart: useCart(), branches: useBranches() }));
    await waitFor(() => result.current.branches.data);
    await sleep(QUOTE_DEBOUNCE_MS + 50);
    expect(api.calls.some((c) => c.url.pathname.endsWith("/cart/quote"))).toBe(false);
    expect(result.current.cart.quote.data).toBeNull();
  });

  test("a refused line is surfaced with its code", async () => {
    quoteApi(() => ({
      body: quoteBody({ refused: [{ index: 0, itemId: ITEM_ID, code: "item.unavailable" }] }),
    })).install();
    const { result } = mount(() => useCart());
    act(() => result.current.add(line));
    await waitFor(() => result.current.quote.data);
    expect(result.current.quote.data?.refused).toEqual([
      { index: 0, itemId: ITEM_ID, code: "item.unavailable" },
    ]);
  });

  test("a failed quote surfaces the error code and keeps the cart", async () => {
    quoteApi(() => ({ status: 422, body: { code: "cart.invalid", title: "bad" } })).install();
    const { result } = mount(() => useCart());
    act(() => result.current.add(line));
    await waitFor(() => result.current.quote.error);
    expect((result.current.quote.error as { code?: string }).code).toBe("cart.invalid");
    expect(result.current.lines).toHaveLength(1);
  });

  test("the fulfillment choice reaches the quote", async () => {
    const api = quoteApi(() => ({ body: quoteBody({ fulfillment: "delivery" }) }));
    api.install();
    const { result } = mount(() => useCart());
    act(() => result.current.setFulfillment("delivery"));
    act(() => result.current.add(line));
    await waitFor(() => result.current.quote.data);
    const body = api.calls.find((c) => c.url.pathname.endsWith("/cart/quote"))?.body as {
      fulfillment: string;
    };
    expect(body.fulfillment).toBe("delivery");
  });
});
