import { describe, expect, test } from "bun:test";
import {
  HANDOFF_MAX_URL_BYTES,
  HANDOFF_PARAMS,
  compactUuid,
  decodeHandoff,
  decodeHandoffCounted,
  encodeHandoff,
  expandUuid,
  handoffQueryBytes,
  mergeCartLines,
} from "./handoff.ts";
import type { CartInput, CartLineInput } from "./schemas.ts";

const uuid = () => crypto.randomUUID();
const cart = (lines: CartLineInput[]): CartInput => ({
  branchId: uuid(),
  fulfillment: "pickup",
  lines,
});
const line = (over: Partial<CartLineInput> = {}): CartLineInput => ({
  itemId: uuid(),
  qty: 1,
  modifierIds: [],
  ...over,
});
const withLines = (c: CartInput, hl: string): URLSearchParams => {
  const params = encodeHandoff(c);
  params.set(HANDOFF_PARAMS.lines, hl);
  return params;
};

describe("handoff codec", () => {
  test("round-trips a cart through the URL", () => {
    const [m1, m2] = [uuid(), uuid()].sort() as [string, string];
    const c = cart([line({ qty: 3, modifierIds: [m1, m2] }), line({ qty: 99 })]);
    expect(decodeHandoff(new URLSearchParams(encodeHandoff(c).toString()))).toEqual(c);
  });

  test("compacts a uuid to 22 characters and back", () => {
    const id = uuid();
    const short = compactUuid(id);
    expect(short).toHaveLength(22);
    expect(short).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(expandUuid(short)).toBe(id);
  });

  test("refuses a compact uuid with non-canonical trailing bits", () => {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const short = compactUuid(uuid());
    const last = alphabet.indexOf(short.slice(-1));
    const forged = short.slice(0, -1) + alphabet[last ^ 1];
    expect(expandUuid(forged)).toBeNull();
  });

  test("drops a line whose qty has a leading zero", () => {
    const c = cart([line()]);
    expect(decodeHandoff(withLines(c, `${compactUuid(uuid())}.07`))).toBeNull();
  });

  test("merges an uppercase uuid with its lowercase form", () => {
    const item = uuid();
    const merged = mergeCartLines([
      { itemId: item.toUpperCase(), qty: 1, modifierIds: [] },
      { itemId: item, qty: 1, modifierIds: [] },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.qty).toBe(2);
  });

  test("returns null for an unknown handoff version", () => {
    const params = encodeHandoff(cart([line()]));
    params.set(HANDOFF_PARAMS.version, "2");
    expect(decodeHandoff(params)).toBeNull();
    params.delete(HANDOFF_PARAMS.version);
    expect(decodeHandoff(params)).toBeNull();
  });

  test("returns null for a bad branch or fulfillment", () => {
    const badBranch = encodeHandoff(cart([line()]));
    badBranch.set(HANDOFF_PARAMS.branch, "not-a-branch");
    expect(decodeHandoff(badBranch)).toBeNull();
    const badMode = encodeHandoff(cart([line()]));
    badMode.set(HANDOFF_PARAMS.fulfillment, "dine_in");
    expect(decodeHandoff(badMode)).toBeNull();
  });

  test("returns null when no line survives", () => {
    const c = cart([line()]);
    expect(decodeHandoff(withLines(c, "garbage"))).toBeNull();
    expect(decodeHandoff(withLines(c, ""))).toBeNull();
  });

  test("drops a malformed line and keeps the rest", () => {
    const good = line({ qty: 2 });
    const c = cart([good]);
    const goodWire = encodeHandoff(c).get(HANDOFF_PARAMS.lines) as string;
    const decoded = decodeHandoff(withLines(c, `@@@.1,${goodWire},short.2`));
    expect(decoded?.lines).toEqual([good]);
  });

  test("drops a line with qty 0 or 100", () => {
    const c = cart([line()]);
    const id = compactUuid(uuid());
    expect(decodeHandoff(withLines(c, `${id}.0`))).toBeNull();
    expect(decodeHandoff(withLines(c, `${id}.100`))).toBeNull();
    expect(decodeHandoff(withLines(c, `${id}.99`))?.lines[0]?.qty).toBe(99);
  });

  test("drops a line with a duplicate modifier", () => {
    const c = cart([line()]);
    const [id, mod] = [compactUuid(uuid()), compactUuid(uuid())];
    expect(decodeHandoff(withLines(c, `${id}.1.${mod}.${mod}`))).toBeNull();
  });

  test("drops a line with more than 25 modifiers", () => {
    const c = cart([line()]);
    const mods = Array.from({ length: 26 }, () => compactUuid(uuid()));
    expect(decodeHandoff(withLines(c, `${compactUuid(uuid())}.1.${mods.join(".")}`))).toBeNull();
  });

  test("merges lines with the same item and modifiers whatever their order", () => {
    const [item, a, b] = [uuid(), uuid(), uuid()];
    const merged = mergeCartLines([
      { itemId: item, qty: 1, modifierIds: [a, b] },
      { itemId: item, qty: 2, modifierIds: [b, a] },
      { itemId: item, qty: 1, modifierIds: [] },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.qty).toBe(3);
    expect(merged[0]?.modifierIds).toEqual([a, b].sort());
    expect(merged[1]?.qty).toBe(1);
  });

  test("caps a merged quantity at 99", () => {
    const item = uuid();
    const merged = mergeCartLines([
      { itemId: item, qty: 60, modifierIds: [] },
      { itemId: item, qty: 60, modifierIds: [] },
    ]);
    expect(merged).toEqual([{ itemId: item, qty: 99, modifierIds: [] }]);
  });

  test("counts malformed and over-cap lines as dropped, not merged ones", () => {
    const good = line();
    const c = cart([good]);
    const goodWire = encodeHandoff(c).get(HANDOFF_PARAMS.lines) as string;
    const extra = Array.from({ length: 32 }, () => `${compactUuid(uuid())}.1`);
    const wire = [goodWire, goodWire, "@@@.1", "short.2", ...extra].join(",");
    const decoded = decodeHandoffCounted(withLines(c, wire));
    expect(decoded?.cart.lines).toHaveLength(30);
    expect(decoded?.dropped).toBe(2 + 3);
  });

  test("keeps at most 30 lines", () => {
    const c = cart([line()]);
    const wire = Array.from({ length: 40 }, () => `${compactUuid(uuid())}.1`).join(",");
    expect(decodeHandoff(withLines(c, wire))?.lines).toHaveLength(30);
  });

  test("handoffQueryBytes counts the encoded query string", () => {
    const params = new URLSearchParams({ a: "é b" });
    expect(handoffQueryBytes(params)).toBe(new TextEncoder().encode("a=%C3%A9+b").length);
  });

  test("a 30-line cart with 25 modifiers each exceeds HANDOFF_MAX_URL_BYTES", () => {
    const lines = Array.from({ length: 30 }, () =>
      line({ modifierIds: Array.from({ length: 25 }, uuid) }),
    );
    expect(handoffQueryBytes(encodeHandoff(cart(lines)))).toBeGreaterThan(HANDOFF_MAX_URL_BYTES);
  });
});
