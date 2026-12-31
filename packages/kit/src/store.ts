export type KitStorage = Pick<Storage, "getItem" | "setItem">;

export type Persisted<T> = {
  get(): T;
  getServer(): T;
  set(next: T): void;
  subscribe(listener: () => void): () => void;
};

export function memoryStorage(): KitStorage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

export function resolveStorage(): KitStorage {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    // access denied: fall through to memory
  }
  return memoryStorage();
}

export function createPersisted<T>(
  key: string,
  storage: KitStorage,
  initial: T,
  parse: (raw: unknown) => T,
): Persisted<T> {
  const listeners = new Set<() => void>();
  let value = initial;
  try {
    const raw = storage.getItem(key);
    if (raw !== null) value = parse(JSON.parse(raw));
  } catch {
    value = initial;
  }
  return {
    get: () => value,
    getServer: () => initial,
    set(next) {
      value = next;
      try {
        storage.setItem(key, JSON.stringify(next));
      } catch {
        // storage full or blocked: the in-memory value still holds
      }
      for (const l of listeners) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
