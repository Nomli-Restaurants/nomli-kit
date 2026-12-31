type Entry = {
  expires: number;
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
};

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type ReadCache = { fetch: typeof fetch; clear(): void };

const MAX_AGE = /(?:^|[\s,])max-age=(\d+)/i;

function maxAgeSeconds(header: string | null): number {
  if (header === null || /no-store|no-cache/i.test(header)) return 0;
  return Number(MAX_AGE.exec(header)?.[1] ?? 0);
}

const responseOf = (e: Omit<Entry, "expires">) =>
  new Response(e.body, { status: e.status, statusText: e.statusText, headers: e.headers });

export function createReadCache(
  base: FetchLike = (input, init) => fetch(input, init),
  now: () => number = Date.now,
): ReadCache {
  const entries = new Map<string, Entry>();
  const pending = new Map<string, Promise<Entry>>();

  const read = async (url: string, init?: RequestInit): Promise<Entry> => {
    const res = await base(url, init);
    const seconds = res.ok ? maxAgeSeconds(res.headers.get("cache-control")) : 0;
    const entry = {
      body: await res.text(),
      expires: now() + seconds * 1000,
      status: res.status,
      statusText: res.statusText,
      headers: [...res.headers.entries()],
    };
    if (seconds > 0) entries.set(url, entry);
    return entry;
  };

  const cached: FetchLike = async (input, init) => {
    const method = (init?.method ?? "GET").toUpperCase();
    if (method !== "GET") return base(input, init);
    const url = String(input);
    const hit = entries.get(url);
    if (hit && hit.expires > now()) return responseOf(hit);
    entries.delete(url);
    let asked = pending.get(url);
    if (!asked) {
      asked = read(url, init).finally(() => pending.delete(url));
      pending.set(url, asked);
    }
    return responseOf(await asked);
  };

  return { fetch: cached as typeof fetch, clear: () => entries.clear() };
}
