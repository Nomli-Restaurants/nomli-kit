import type {
  Branch,
  BranchSummary,
  CartLineInput,
  CartQuote,
  Content,
  Fulfillment,
  Item,
  Menu,
  Shop,
} from "@nomli/storefront-api";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { startCheckout } from "./checkout.ts";
import { useKit } from "./provider.tsx";
import type { Persisted } from "./store.ts";

export const QUOTE_DEBOUNCE_MS = 250;

export type Query<T> = {
  data: T | null;
  error: Error | null;
  loading: boolean;
  refetch(): void;
};

type QueryOptions = { debounceMs?: number; keepPrevious?: boolean };

function useQuery<T>(
  key: string | null,
  run: () => Promise<T>,
  { debounceMs = 0, keepPrevious = false }: QueryOptions = {},
): Query<T> {
  const [state, setState] = useState<{ key: string | null; data: T | null; error: Error | null }>({
    key: null,
    data: null,
    error: null,
  });
  const [nonce, setNonce] = useState(0);
  const runRef = useRef(run);
  runRef.current = run;

  // biome-ignore lint/correctness/useExhaustiveDependencies: nonce re-runs the effect on refetch
  useEffect(() => {
    if (key === null) return;
    let live = true;
    const go = () =>
      runRef.current().then(
        (data) => live && setState({ key, data, error: null }),
        (err: unknown) =>
          live &&
          setState((s) => ({
            key,
            data: keepPrevious ? s.data : null,
            error: err instanceof Error ? err : new Error(String(err)),
          })),
      );
    if (debounceMs <= 0) {
      go();
      return () => {
        live = false;
      };
    }
    const timer = setTimeout(go, debounceMs);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, nonce, debounceMs, keepPrevious]);

  const settled = key !== null && state.key === key;
  return {
    data: key !== null && (settled || keepPrevious) ? state.data : null,
    error: settled ? state.error : null,
    loading: key !== null && !settled,
    refetch: useCallback(() => setNonce((n) => n + 1), []),
  };
}

function useStored<T>(store: Persisted<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getServer);
}

export function useShop(): Query<Shop> {
  const { client, tenant } = useKit();
  return useQuery(`shop:${tenant}`, () => client.shop());
}

export function useBranches(): Query<BranchSummary[]> {
  const { client, tenant } = useKit();
  const q = useQuery(`branches:${tenant}`, () => client.branches());
  return { ...q, data: q.data ? q.data.branches : null };
}

type Branches = Query<BranchSummary[]>;

const pickBranch = (data: Branches["data"], stored: string | null) =>
  !data || data.some((b) => b.id === stored) ? stored : (data[0]?.id ?? null);

export function useBranchId(): string | null {
  return pickBranch(useBranches().data, useStored(useKit().branch));
}

export type UseFulfillment = {
  /** What the selected branch offers, empty until that is known. */
  options: Fulfillment[];
  value: Fulfillment;
  set(f: Fulfillment): void;
};

/** One read of the cart, the branch and what it offers, so they never disagree. */
export function useSelection() {
  const kit = useKit();
  const { lines, fulfillment: chosen } = useStored(kit.cart);
  const stored = useStored(kit.branch);
  const { data, error } = useBranches();
  const branchId = pickBranch(data, stored);
  const offered = data?.find((b) => b.id === branchId)?.fulfillment ?? [];
  const options = (["delivery", "pickup"] as const).filter((f) => offered.includes(f));
  const kept = chosen && (options.length === 0 || options.includes(chosen)) ? chosen : null;
  return {
    lines,
    branchId,
    options,
    // Delivery before a choice: checkout asks for an address, so a wrong guess shows.
    fulfillment: kept ?? options[0] ?? ("delivery" as const),
    ready: options.length > 0 || (error !== null && chosen !== null),
    loaded: data !== null && branchId !== null,
    error,
  };
}

export function useFulfillment(): UseFulfillment {
  const { options, fulfillment } = useSelection();
  return { options, value: fulfillment, set: useKit().cart.setFulfillment };
}

export function useCartState(): { lines: CartLineInput[]; fulfillment: Fulfillment } {
  const { lines, fulfillment } = useSelection();
  return { lines, fulfillment };
}

export function useBranch(): { branch: Branch | null; select(id: string): void } {
  const kit = useKit();
  const id = useBranchId();
  const q = useQuery(id && `branch:${id}`, () => kit.client.branch(id as string));
  return { branch: q.data, select: (next) => kit.branch.set(next) };
}

export function useMenu(opts: { branchId?: string } = {}): Query<Menu> {
  const { client } = useKit();
  const selected = useBranchId();
  const id = opts.branchId ?? selected;
  return useQuery(id && `menu:${id}`, () => client.menu(id as string));
}

export function useItem(itemId: string): Query<Item> {
  const { client } = useKit();
  const id = useBranchId();
  return useQuery(`item:${id}:${itemId}`, () => client.item(itemId, id ?? undefined));
}

export function useContent(): Query<Content> {
  const { client, tenant } = useKit();
  return useQuery(`content:${tenant}`, () => client.content());
}

export type UseCart = {
  lines: CartLineInput[];
  fulfillment: Fulfillment;
  quote: Query<CartQuote>;
  add(line: CartLineInput): void;
  setQty(index: number, qty: number): void;
  remove(index: number): void;
  clear(): void;
  setFulfillment(f: Fulfillment): void;
};

export function useCart(): UseCart {
  const { client, cart } = useKit();
  const { lines, fulfillment, branchId, ready, error } = useSelection();
  const key =
    ready && branchId && lines.length > 0
      ? `quote:${JSON.stringify({ branchId, fulfillment, lines })}`
      : null;
  const quote = useQuery(
    key,
    () => client.quote({ branchId: branchId as string, fulfillment, lines }),
    { debounceMs: QUOTE_DEBOUNCE_MS, keepPrevious: true },
  );
  return {
    lines,
    fulfillment,
    quote: ready || lines.length === 0 ? quote : { ...quote, error },
    add: cart.add,
    setQty: cart.setQty,
    remove: cart.remove,
    clear: cart.clear,
    setFulfillment: cart.setFulfillment,
  };
}

export function useCheckout(): { start(fulfillment: Fulfillment): Promise<void> } {
  const { client, cart } = useKit();
  const branchId = useBranchId();
  const { lines } = useStored(cart);
  return { start: (fulfillment) => startCheckout(client, { branchId, lines }, fulfillment) };
}
