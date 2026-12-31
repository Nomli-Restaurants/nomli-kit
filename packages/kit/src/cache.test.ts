import { describe, expect, test } from "bun:test";
import { createReadCache } from "./cache.ts";

function upstream(headers: Record<string, string>) {
  let hits = 0;
  const fn = async () => {
    hits += 1;
    return new Response(JSON.stringify({ n: hits }), { status: 200, headers });
  };
  return { fn, hits: () => hits };
}

describe("read cache", () => {
  test("reads honour max-age", async () => {
    let t = 0;
    const up = upstream({ "cache-control": "public, max-age=30" });
    const cache = createReadCache(up.fn, () => t);
    expect(await (await cache.fetch("https://x.test/a")).json()).toEqual({ n: 1 });
    t = 29_000;
    expect(await (await cache.fetch("https://x.test/a")).json()).toEqual({ n: 1 });
    expect(up.hits()).toBe(1);
    t = 30_001;
    expect(await (await cache.fetch("https://x.test/a")).json()).toEqual({ n: 2 });
    expect(up.hits()).toBe(2);
  });

  test("reads made at the same time share one request", async () => {
    const up = upstream({});
    const cache = createReadCache(up.fn, () => 0);
    const both = await Promise.all([
      cache.fetch("https://x.test/a"),
      cache.fetch("https://x.test/a"),
    ]);
    expect(await Promise.all(both.map((r) => r.json()))).toEqual([{ n: 1 }, { n: 1 }]);
    await cache.fetch("https://x.test/a");
    expect(up.hits()).toBe(2);
  });

  test("a read that fails is asked again next time", async () => {
    let hits = 0;
    const cache = createReadCache(async () => {
      hits += 1;
      if (hits === 1) throw new Error("offline");
      return new Response("{}");
    });
    await expect(cache.fetch("https://x.test/a")).rejects.toThrow("offline");
    expect((await cache.fetch("https://x.test/a")).ok).toBe(true);
  });

  test("a response without max-age is not kept", async () => {
    const up = upstream({});
    const cache = createReadCache(up.fn, () => 0);
    await cache.fetch("https://x.test/a");
    await cache.fetch("https://x.test/a");
    expect(up.hits()).toBe(2);
  });

  test("no-store is not kept", async () => {
    const up = upstream({ "cache-control": "max-age=60, no-store" });
    const cache = createReadCache(up.fn, () => 0);
    await cache.fetch("https://x.test/a");
    await cache.fetch("https://x.test/a");
    expect(up.hits()).toBe(2);
  });

  test("a post is never served from the cache", async () => {
    const up = upstream({ "cache-control": "max-age=60" });
    const cache = createReadCache(up.fn, () => 0);
    await cache.fetch("https://x.test/a", { method: "POST" });
    await cache.fetch("https://x.test/a", { method: "POST" });
    expect(up.hits()).toBe(2);
  });

  test("each url is cached on its own", async () => {
    const up = upstream({ "cache-control": "max-age=60" });
    const cache = createReadCache(up.fn, () => 0);
    await cache.fetch("https://x.test/a?branchId=1");
    await cache.fetch("https://x.test/a?branchId=2");
    expect(up.hits()).toBe(2);
  });

  test("an error response is not kept", async () => {
    let hits = 0;
    const cache = createReadCache(
      async () => {
        hits += 1;
        return new Response("{}", { status: 500, headers: { "cache-control": "max-age=60" } });
      },
      () => 0,
    );
    await cache.fetch("https://x.test/a");
    await cache.fetch("https://x.test/a");
    expect(hits).toBe(2);
  });
});
