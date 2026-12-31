import { describe, expect, test } from "bun:test";
import { StorefrontError, createStorefrontClient } from "./client.ts";

const KEY = `nomli_pk_${"a".repeat(32)}`;
const calls: { url: string; init: RequestInit | undefined }[] = [];

const clientWith = (respond: () => Response) =>
  createStorefrontClient({
    apiBase: "https://api.example.com",
    key: KEY,
    fetch: (async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return respond();
    }) as typeof fetch,
  });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("storefront client", () => {
  test("every request carries the key as a query parameter", async () => {
    calls.length = 0;
    const client = clientWith(() => json({ branches: [] }));
    await client.branches();
    const url = new URL(calls[0]?.url ?? "");
    expect(url.pathname).toBe("/storefront/2027-01/branches");
    expect(url.searchParams.get("key")).toBe(KEY);
  });

  test("the client never sends credentials", async () => {
    calls.length = 0;
    const client = clientWith(() => json({ branches: [] }));
    await client.branches();
    expect(calls[0]?.init?.credentials).toBe("omit");
  });

  test("a problem+json error surfaces its code", async () => {
    const client = clientWith(() =>
      json({ code: "storefront.branch_not_found", status: 404, title: "Not found" }, 404),
    );
    const err = await client.branches().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StorefrontError);
    expect((err as StorefrontError).code).toBe("storefront.branch_not_found");
    expect((err as StorefrontError).status).toBe(404);
  });

  test("an error carries how long the server asks to wait", async () => {
    const waitOf = (value?: string) =>
      clientWith(() => {
        const headers = value === undefined ? undefined : { "retry-after": value };
        return new Response("{}", { status: 429, ...(headers ? { headers } : {}) });
      })
        .branches()
        .catch((e: StorefrontError) => e.retryAfterMs);
    expect(await waitOf("3")).toBe(3000);
    expect(await waitOf("Fri, 25 Dec 2026 10:00:00 GMT")).toBeUndefined();
    expect(await waitOf()).toBeUndefined();
  });

  test("a POST carries the key, no credentials and a json body", async () => {
    calls.length = 0;
    const client = clientWith(() => json({ url: "https://shop.example.com/cart" }));
    const cart = {
      branchId: crypto.randomUUID(),
      fulfillment: "pickup" as const,
      lines: [{ itemId: crypto.randomUUID(), qty: 1, modifierIds: [] }],
    };
    await client.handoff(cart);
    const call = calls[0];
    expect(new URL(call?.url ?? "").searchParams.get("key")).toBe(KEY);
    expect(call?.init?.method).toBe("POST");
    expect(call?.init?.credentials).toBe("omit");
    expect(JSON.parse(String(call?.init?.body))).toEqual(cart);
  });

  test("a response that fails its schema is an error", async () => {
    const client = clientWith(() => json({ branches: "nope" }));
    const err = await client.branches().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StorefrontError);
  });
});
