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

export function createReadCache(
  base: FetchLike = (input, init) => fetch(input, init),
  now: () => number = Date.now,
): ReadCache {
  const entries = new Map<string, Entry>();

  const cached: FetchLike = async (input, init) => {
    const method = (init?.method ?? "GET").toUpperCase();
    if (method !== "GET") return base(input, init);
    const url = String(input);
    const hit = entries.get(url);
    if (hit && hit.expires > now()) {
      return new Response(hit.body, {
        status: hit.status,
        statusText: hit.statusText,
        headers: hit.headers,
      });
    }
    entries.delete(url);
    const res = await base(input, init);
    const seconds = res.ok ? maxAgeSeconds(res.headers.get("cache-control")) : 0;
    if (seconds <= 0) return res;
    const body = await res.text();
    entries.set(url, {
      expires: now() + seconds * 1000,
      status: res.status,
      statusText: res.statusText,
      headers: [...res.headers.entries()],
      body,
    });
    return new Response(body, {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  };

  return { fetch: cached as typeof fetch, clear: () => entries.clear() };
}
