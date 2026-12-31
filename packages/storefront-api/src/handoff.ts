import { type CartInput, CartLineInput, Fulfillment } from "./schemas.ts";

export const HANDOFF_VERSION = "1";
export const HANDOFF_PARAMS = {
  version: "hv",
  branch: "hb",
  fulfillment: "hf",
  lines: "hl",
} as const;
export const HANDOFF_MAX_URL_BYTES = 6000;

const MAX_LINES = 30;
const MAX_QTY = 99;
const MAX_MODIFIERS = 25;
const COMPACT_PATTERN = /^[A-Za-z0-9_-]{22}$/;

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const bin = atob(`${text.replaceAll("-", "+").replaceAll("_", "/")}==`);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const hexOf = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export function compactUuid(id: string): string {
  const hex = id.replaceAll("-", "");
  return toBase64Url(Uint8Array.from(hex.match(/../g) ?? [], (h) => Number.parseInt(h, 16)));
}

export function expandUuid(compact: string): string | null {
  if (!COMPACT_PATTERN.test(compact)) return null;
  const bytes = fromBase64Url(compact);
  if (bytes.length !== 16 || toBase64Url(bytes) !== compact) return null;
  const hex = hexOf(bytes);
  const id = [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
  return CartLineInput.shape.itemId.safeParse(id).success ? id : null;
}

const lineKey = (line: CartLineInput) => `${line.itemId}::${line.modifierIds.join(",")}`;

export function mergeCartLines(lines: CartLineInput[]): CartLineInput[] {
  const merged = new Map<string, CartLineInput>();
  for (const line of lines) {
    const itemId = line.itemId.toLowerCase();
    const modifierIds = line.modifierIds.map((id) => id.toLowerCase()).sort();
    const key = lineKey({ itemId, qty: line.qty, modifierIds });
    const seen = merged.get(key);
    if (seen) seen.qty = Math.min(MAX_QTY, seen.qty + line.qty);
    else merged.set(key, { itemId, qty: Math.min(MAX_QTY, line.qty), modifierIds });
  }
  return [...merged.values()];
}

export function encodeHandoff(cart: CartInput): URLSearchParams {
  const lines = mergeCartLines(cart.lines).map((line) =>
    [compactUuid(line.itemId), String(line.qty), ...line.modifierIds.map(compactUuid)].join("."),
  );
  const params = new URLSearchParams();
  params.set(HANDOFF_PARAMS.version, HANDOFF_VERSION);
  params.set(HANDOFF_PARAMS.branch, compactUuid(cart.branchId));
  params.set(HANDOFF_PARAMS.fulfillment, cart.fulfillment);
  params.set(HANDOFF_PARAMS.lines, lines.join(","));
  return params;
}

export function handoffQueryBytes(params: URLSearchParams): number {
  return new TextEncoder().encode(params.toString()).length;
}

function decodeLine(wire: string): CartLineInput | null {
  const [item, qty, ...mods] = wire.split(".");
  const itemId = item === undefined ? null : expandUuid(item);
  if (!itemId || qty === undefined || !/^[1-9]\d{0,2}$/.test(qty)) return null;
  const count = Number(qty);
  if (count < 1 || count > MAX_QTY || mods.length > MAX_MODIFIERS) return null;
  const modifierIds: string[] = [];
  for (const mod of mods) {
    const id = expandUuid(mod);
    if (!id || modifierIds.includes(id)) return null;
    modifierIds.push(id);
  }
  return { itemId, qty: count, modifierIds: modifierIds.sort() };
}

export type DecodedHandoff = { cart: CartInput; dropped: number };

export function decodeHandoffCounted(params: URLSearchParams): DecodedHandoff | null {
  if (params.get(HANDOFF_PARAMS.version) !== HANDOFF_VERSION) return null;
  const branchId = expandUuid(params.get(HANDOFF_PARAMS.branch) ?? "");
  const fulfillment = Fulfillment.safeParse(params.get(HANDOFF_PARAMS.fulfillment));
  if (!branchId || !fulfillment.success) return null;
  const wire = (params.get(HANDOFF_PARAMS.lines) ?? "").split(",").filter((w) => w !== "");
  const decoded = wire.map(decodeLine).filter((line): line is CartLineInput => line !== null);
  const merged = mergeCartLines(decoded);
  const lines = merged.slice(0, MAX_LINES);
  if (lines.length === 0) return null;
  const dropped = wire.length - decoded.length + merged.length - lines.length;
  return { cart: { branchId, fulfillment: fulfillment.data, lines }, dropped };
}

export function decodeHandoff(params: URLSearchParams): CartInput | null {
  return decodeHandoffCounted(params)?.cart ?? null;
}
