export const ORDERING_PATHS: readonly string[] = [
  "/t",
  "/order",
  "/cart",
  "/checkout",
  "/account",
  "/orders",
  "/sign-in",
  "/menu",
  "/terms",
];

export const SITE_RESERVED_PATHS: readonly string[] = [...ORDERING_PATHS, "/preview"];

// Site hosts answer 404 here; nothing sits behind these prefixes.
export const SITE_CLOSED_PATHS: readonly string[] = ["/api", "/ws", "/__nomli"];

export function matchesPathPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
