import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildOpenApi, serializeOpenApi } from "./openapi.ts";
import { findBreakingChanges } from "./openapi-compat.ts";

const dir = join(import.meta.dir, "..", "openapi");
const read = (name: string) => readFileSync(join(dir, name), "utf8");

describe("openapi", () => {
  test("the committed openapi matches the schemas", () => {
    expect(read("2027-01.json")).toBe(serializeOpenApi(buildOpenApi()));
  });

  test("documents every storefront route", () => {
    const doc = buildOpenApi();
    expect(Object.keys(doc.paths).sort()).toEqual([
      "/storefront/2027-01/branches",
      "/storefront/2027-01/branches/{id}",
      "/storefront/2027-01/cart/quote",
      "/storefront/2027-01/categories",
      "/storefront/2027-01/checkout/handoff",
      "/storefront/2027-01/content",
      "/storefront/2027-01/deals",
      "/storefront/2027-01/images/w{width}/{key}",
      "/storefront/2027-01/items/{handle}",
      "/storefront/2027-01/menu",
      "/storefront/2027-01/nomli.js",
      "/storefront/2027-01/openapi.json",
      "/storefront/2027-01/shop",
    ]);
  });

  test("documents handoff_too_large as 422 and tenant.not_found as 404", () => {
    const ops = buildOpenApi().paths["/storefront/2027-01/checkout/handoff"]?.["post"] as {
      responses: Record<string, { description: string }>;
    };
    expect(ops.responses["422"]?.description).toContain("storefront.handoff_too_large");
    expect(ops.responses["404"]?.description).toContain("tenant.not_found");
  });

  test("gated routes take the key query parameter and key-less routes do not", () => {
    const doc = buildOpenApi();
    const hasKey = (p: string) =>
      doc.paths[p]?.["get"]?.parameters?.some((x) => x.name === "key") ?? false;
    expect(hasKey("/storefront/2027-01/shop")).toBe(true);
    expect(hasKey("/storefront/2027-01/openapi.json")).toBe(false);
    expect(hasKey("/storefront/2027-01/nomli.js")).toBe(false);
  });

  test("2027-01 keeps every path and response field of its baseline", () => {
    const baseline = JSON.parse(read("2027-01.baseline.json"));
    expect(findBreakingChanges(baseline, buildOpenApi())).toEqual([]);
  });
});

describe("findBreakingChanges", () => {
  const doc = (props: Record<string, unknown>) => ({
    paths: {
      "/a": {
        get: {
          responses: {
            "200": {
              content: {
                "application/json": {
                  schema: { type: "object", properties: props },
                },
              },
            },
          },
        },
      },
    },
  });

  test("an added field is allowed", () => {
    const next = doc({ a: { type: "string" }, b: { type: "string" } });
    expect(findBreakingChanges(doc({ a: { type: "string" } }), next)).toEqual([]);
  });

  test("a removed field is breaking", () => {
    const out = findBreakingChanges(doc({ a: { type: "string" } }), doc({}));
    expect(out.length).toBe(1);
  });

  test("a changed type is breaking", () => {
    const out = findBreakingChanges(
      doc({ a: { type: "string" } }),
      doc({ a: { type: "integer" } }),
    );
    expect(out.length).toBe(1);
  });

  test("a removed path is breaking", () => {
    expect(findBreakingChanges(doc({}), { paths: {} }).length).toBe(1);
  });

  test("a removed method is breaking", () => {
    expect(findBreakingChanges(doc({}), { paths: { "/a": {} } }).length).toBe(1);
  });

  test("a removed enum value is breaking", () => {
    const base = doc({ a: { type: "string", enum: ["x", "y"] } });
    const next = doc({ a: { type: "string", enum: ["x"] } });
    expect(findBreakingChanges(base, next).length).toBe(1);
  });

  test("a field that stops being required is breaking", () => {
    const base = { type: "object", properties: { a: { type: "string" } }, required: ["a"] };
    const next = { type: "object", properties: { a: { type: "string" } }, required: [] };
    const wrap = (schema: unknown) => ({
      paths: {
        "/a": { get: { responses: { "200": { content: { "application/json": { schema } } } } } },
      },
    });
    expect(findBreakingChanges(wrap(base), wrap(next)).length).toBe(1);
  });

  test("a removed nested array item field is breaking", () => {
    const arr = (p: Record<string, unknown>) => ({
      a: { type: "array", items: { type: "object", properties: p } },
    });
    const out = findBreakingChanges(doc(arr({ id: { type: "string" } })), doc(arr({})));
    expect(out.length).toBe(1);
  });

  test("a removed union branch is breaking", () => {
    const u = (n: number) => ({
      a: { anyOf: [{ type: "string" }, { type: "null" }].slice(0, n) },
    });
    expect(findBreakingChanges(doc(u(2)), doc(u(1))).length).toBe(1);
  });
});
