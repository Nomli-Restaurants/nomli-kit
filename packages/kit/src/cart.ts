import { CartLineInput, Fulfillment, mergeCartLines } from "@nomli/storefront-api";
import { createPersisted, type KitStorage, type Persisted } from "./store.ts";

/** `fulfillment` is null until the visitor chooses. */
export type CartState = { lines: CartLineInput[]; fulfillment: Fulfillment | null };
export type CartStore = Persisted<CartState> & {
  add(line: CartLineInput): void;
  setQty(index: number, qty: number): void;
  remove(index: number): void;
  clear(): void;
  setFulfillment(f: Fulfillment): void;
};

const EMPTY: CartState = { lines: [], fulfillment: null };

const idsOnly = (l: CartLineInput): CartLineInput => ({
  itemId: l?.itemId,
  qty: l?.qty,
  modifierIds: [...(l?.modifierIds ?? [])],
});

function parse(raw: unknown): CartState {
  const body = (raw ?? {}) as { lines?: unknown; fulfillment?: unknown };
  const lines = Array.isArray(body.lines)
    ? body.lines.flatMap((l) => {
        const ok = CartLineInput.safeParse(idsOnly(l as CartLineInput));
        return ok.success ? [ok.data] : [];
      })
    : [];
  return { lines, fulfillment: Fulfillment.safeParse(body.fulfillment).data ?? null };
}

export function createCartStore(tenant: string, storage: KitStorage): CartStore {
  const base = createPersisted(`nomli-kit:${tenant}:cart`, storage, EMPTY, parse);
  const lines = () => base.get().lines;
  const put = (next: CartLineInput[]) => base.set({ ...base.get(), lines: next });
  return {
    ...base,
    add: (line) => put(mergeCartLines([...lines(), idsOnly(line)])),
    setQty: (index, qty) =>
      put(
        mergeCartLines(
          lines().flatMap((l, i) => (i !== index ? [l] : qty >= 1 ? [{ ...l, qty }] : [])),
        ),
      ),
    remove: (index) => put(lines().filter((_, i) => i !== index)),
    clear: () => put([]),
    setFulfillment: (fulfillment) => base.set({ ...base.get(), fulfillment }),
  };
}
