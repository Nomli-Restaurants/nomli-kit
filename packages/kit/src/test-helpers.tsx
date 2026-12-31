import { act, render, renderHook, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { NomliProvider } from "./provider.tsx";
import { memoryStorage } from "./store.ts";

export const KEY = `nomli_pk_${"a".repeat(32)}`;
export const BRANCH_A = "11111111-1111-4111-8111-111111111111";
export const BRANCH_B = "22222222-2222-4222-8222-222222222222";
export const ITEM_ID = "33333333-3333-4333-8333-333333333333";
export const MOD_A = "44444444-4444-4444-8444-444444444444";

export const money = (n: number) => ({
  amountMinor: n,
  currency: "PKR",
  formatted: `Rs ${n / 100}`,
});

export const branch = (id: string) => ({
  id,
  name: `Branch ${id.slice(0, 1)}`,
  city: null,
  country: null,
  currency: "PKR",
  lat: null,
  lng: null,
  fulfillment: ["pickup", "delivery"],
  isOpenNow: true,
  nextOpensAt: null,
  todaysHours: null,
});

export const quoteBody = (over: Record<string, unknown> = {}) => ({
  branchId: BRANCH_A,
  fulfillment: "pickup",
  lines: [],
  refused: [],
  subtotal: money(30000),
  tax: money(0),
  deliveryFee: null,
  total: money(30000),
  charges: { status: "ok" },
  ...over,
});

export type Call = { method: string; url: URL; body: unknown };
export type Reply = { status?: number; body: unknown; headers?: Record<string, string> };
export type Handler = (call: Call) => Reply | Promise<Reply>;

export function fakeApi(handlers: Record<string, Handler>) {
  const calls: Call[] = [];
  const impl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const call: Call = {
      method: init?.method ?? "GET",
      url,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const name = url.pathname.replace(/^\/storefront\/[^/]+\//, "");
    const handler = handlers[name];
    if (!handler) return new Response("{}", { status: 404 });
    const reply = await handler(call);
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { "content-type": "application/json", ...reply.headers },
    });
  };
  return { calls, install: () => (globalThis.fetch = impl as typeof fetch) };
}

export function mount<T, P = undefined>(
  hook: (props: P) => T,
  opts: { tenant?: string; storage?: Storage; props?: P } = {},
) {
  const storage = opts.storage ?? (memoryStorage() as Storage);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <NomliProvider publishableKey={KEY} tenant={opts.tenant ?? "demo"} storage={storage}>
      {children}
    </NomliProvider>
  );
  return {
    ...renderHook(hook, {
      wrapper,
      ...(opts.props === undefined ? {} : { initialProps: opts.props }),
    }),
    storage,
  };
}

export function renderIn(ui: ReactNode, opts: { tenant?: string; storage?: Storage } = {}) {
  const storage = opts.storage ?? (memoryStorage() as Storage);
  const view = render(
    <NomliProvider publishableKey={KEY} tenant={opts.tenant ?? "demo"} storage={storage}>
      {ui}
    </NomliProvider>,
  );
  return { ...view, ...within(view.container), storage };
}

export const summary = (over: Record<string, unknown> = {}) => ({
  id: ITEM_ID,
  slug: "zinger",
  name: "Zinger",
  description: "Crispy",
  price: money(45000),
  compareAt: null,
  badges: [],
  image: null,
  hasModifiers: false,
  ...over,
});

export const fullItem = (over: Record<string, unknown> = {}) => ({
  ...summary(),
  available: true,
  modifierGroups: null,
  ...over,
});

export const sizeGroup = {
  id: "55555555-5555-4555-8555-555555555555",
  name: "Size",
  selection: "single",
  minSelect: 1,
  maxSelect: 1,
  options: [
    { id: MOD_A, name: "Large", priceDelta: money(5000), isDefault: false },
    {
      id: "66666666-6666-4666-8666-666666666666",
      name: "Small",
      priceDelta: money(0),
      isDefault: false,
    },
  ],
};

export const cartKey = "nomli-kit:demo:cart";

export { render };

export async function waitFor<T>(probe: () => T | null | undefined | false, ms = 3000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const found = probe();
    if (found) return found;
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
}

export const sleep = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

export function one(root: ParentNode, selector: string): HTMLElement {
  const found = root.querySelectorAll<HTMLElement>(selector);
  if (found.length !== 1) throw new Error(`expected one ${selector}, found ${found.length}`);
  return found[0] as HTMLElement;
}
