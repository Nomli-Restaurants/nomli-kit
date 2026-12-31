import type { z } from "zod";
import {
  Branch,
  Branches,
  type CartInput,
  CartQuote,
  Categories,
  Content,
  Deals,
  Handoff,
  Item,
  Menu,
  Shop,
} from "./schemas.ts";
import { STOREFRONT_API_VERSION, STOREFRONT_KEY_QUERY } from "./version.ts";

export class StorefrontError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "StorefrontError";
  }
}

export type StorefrontClientOptions = { apiBase: string; key: string; fetch?: typeof fetch };

export type StorefrontClient = ReturnType<typeof createStorefrontClient>;

export function createStorefrontClient(opts: StorefrontClientOptions) {
  const base = opts.apiBase.replace(/\/+$/, "");
  const doFetch = opts.fetch ?? fetch;

  async function call<S extends z.ZodType>(
    schema: S,
    path: string,
    init: {
      method?: "GET" | "POST";
      body?: unknown;
      query?: Record<string, string | undefined>;
    } = {},
  ): Promise<z.infer<S>> {
    const url = new URL(`${base}/storefront/${STOREFRONT_API_VERSION}/${path}`);
    url.searchParams.set(STOREFRONT_KEY_QUERY, opts.key);
    for (const [k, v] of Object.entries(init.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, v);
    }
    const res = await doFetch(url.toString(), {
      method: init.method ?? "GET",
      credentials: "omit",
      ...(init.body === undefined
        ? {}
        : { headers: { "content-type": "application/json" }, body: JSON.stringify(init.body) }),
    });
    const payload: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const problem = (payload ?? {}) as { code?: unknown; title?: unknown };
      const code = typeof problem.code === "string" ? problem.code : "storefront.request_failed";
      const title = typeof problem.title === "string" ? problem.title : res.statusText;
      const wait = Number(res.headers.get("retry-after") ?? Number.NaN) * 1000;
      throw new StorefrontError(code, res.status, title, Number.isNaN(wait) ? undefined : wait);
    }
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new StorefrontError("storefront.bad_response", res.status, parsed.error.message);
    }
    return parsed.data;
  }

  return {
    shop: () => call(Shop, "shop"),
    branches: () => call(Branches, "branches"),
    branch: (id: string) => call(Branch, `branches/${encodeURIComponent(id)}`),
    menu: (branchId: string) => call(Menu, "menu", { query: { branchId } }),
    categories: (branchId: string) => call(Categories, "categories", { query: { branchId } }),
    item: (handle: string, branchId?: string) =>
      call(Item, `items/${encodeURIComponent(handle)}`, { query: { branchId } }),
    deals: (branchId: string) => call(Deals, "deals", { query: { branchId } }),
    content: () => call(Content, "content"),
    quote: (cart: CartInput) => call(CartQuote, "cart/quote", { method: "POST", body: cart }),
    handoff: (cart: CartInput) => call(Handoff, "checkout/handoff", { method: "POST", body: cart }),
  };
}
