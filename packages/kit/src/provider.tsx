import {
  createStorefrontClient,
  STOREFRONT_KEY_PATTERN,
  type StorefrontClient,
} from "@nomli/storefront-api";
import { createContext, type ReactNode, useContext, useMemo, useState } from "react";
import { createAttribution } from "./attribution.ts";
import { AttributionContext } from "./attribution-context.ts";
import { createReadCache } from "./cache.ts";
import { type CartStore, createCartStore } from "./cart.ts";
import { DefaultPoweredBy } from "./components/PoweredBy.tsx";
import { en } from "./strings/en.ts";
import { createPersisted, type KitStorage, type Persisted, resolveStorage } from "./store.ts";

export const DEFAULT_API_BASE = "https://api.nomli.co";

export type KitContextValue = {
  client: StorefrontClient;
  tenant: string;
  cart: CartStore;
  branch: Persisted<string | null>;
};

const KitContext = createContext<KitContextValue | null>(null);

export type NomliProviderProps = {
  publishableKey: string;
  apiBase?: string;
  tenant: string;
  storage?: KitStorage;
  children: ReactNode;
};

export function NomliProvider(props: NomliProviderProps) {
  const { publishableKey, apiBase = DEFAULT_API_BASE, tenant, storage } = props;
  if (!STOREFRONT_KEY_PATTERN.test(publishableKey)) throw new Error(en.invalidKey);

  const [attribution] = useState(createAttribution);
  const value = useMemo<KitContextValue>(() => {
    const store = storage ?? resolveStorage();
    const cache = createReadCache();
    return {
      client: createStorefrontClient({ apiBase, key: publishableKey, fetch: cache.fetch }),
      tenant,
      cart: createCartStore(tenant, store),
      branch: createPersisted<string | null>(`nomli-kit:${tenant}:branch`, store, null, (raw) =>
        typeof raw === "string" ? raw : null,
      ),
    };
  }, [publishableKey, apiBase, tenant, storage]);

  return (
    <KitContext.Provider value={value}>
      <AttributionContext.Provider value={attribution}>
        {props.children}
        <DefaultPoweredBy attribution={attribution} />
      </AttributionContext.Provider>
    </KitContext.Provider>
  );
}

export function useKit(): KitContextValue {
  const value = useContext(KitContext);
  if (!value) throw new Error(en.missingProvider);
  return value;
}
