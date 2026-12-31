import { z } from "zod";
import { DeployFileSchema } from "./file.ts";
import { matchesPathPrefix, SITE_CLOSED_PATHS, SITE_RESERVED_PATHS } from "./paths.ts";

export const SITE_CLAIMABLE_PATHS = ["/menu", "/terms"] as const;
export type SiteClaimablePath = (typeof SITE_CLAIMABLE_PATHS)[number];

export const SITE_DENIED_PATHS: readonly string[] = [
  ...SITE_CLOSED_PATHS,
  "/.well-known/acme-challenge",
];

export const SITE_LIMITS = {
  maxFiles: 2000,
  maxFileBytes: 10_485_760,
  maxVideoBytes: 4_194_304,
  maxTotalBytes: 104_857_600,
  maxPathLength: 512,
  maxTenantBytes: 2_147_483_648,
} as const;

const UTF8 = "; charset=utf-8";
export const SITE_CONTENT_TYPES: Readonly<Record<string, string>> = Object.freeze({
  html: `text/html${UTF8}`,
  css: `text/css${UTF8}`,
  js: `text/javascript${UTF8}`,
  mjs: `text/javascript${UTF8}`,
  json: `application/json${UTF8}`,
  map: `application/json${UTF8}`,
  txt: `text/plain${UTF8}`,
  xml: `application/xml${UTF8}`,
  webmanifest: "application/manifest+json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  wasm: "application/wasm",
  mp4: "video/mp4",
  webm: "video/webm",
  glb: "model/gltf-binary",
  gltf: "model/gltf+json",
  riv: "application/octet-stream",
  lottie: "application/zip",
});

export function siteContentTypeOf(path: string): string | null {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  if (dot < 0) return null;
  const ext = name.slice(dot + 1).toLowerCase();
  return Object.hasOwn(SITE_CONTENT_TYPES, ext) ? (SITE_CONTENT_TYPES[ext] ?? null) : null;
}

export const isVideoPath = (path: string) => siteContentTypeOf(path)?.startsWith("video/") ?? false;

export const isOversizedVideo = (f: { path: string; size: number }) =>
  isVideoPath(f.path) && f.size > SITE_LIMITS.maxVideoBytes;

// RFC 3986 pchar minus "%": a request path matches the stored path byte for byte.
const SITE_PATH_CHARS = /^[A-Za-z0-9\-._~!$&'()*+,;=:@/]+$/;

export function normalizeSitePath(raw: string): string | null {
  if (raw.length < 2 || raw.length > SITE_LIMITS.maxPathLength) return null;
  if (!raw.startsWith("/") || !SITE_PATH_CHARS.test(raw)) return null;
  for (const segment of raw.slice(1).split("/")) {
    if (segment === "" || segment === "." || segment === "..") return null;
  }
  return raw;
}

export function servedPathOf(filePath: string): string {
  if (filePath === "/index.html") return "/";
  if (filePath.endsWith("/index.html")) return filePath.slice(0, -"/index.html".length);
  if (filePath.endsWith(".html")) return filePath.slice(0, -".html".length);
  return filePath;
}

const LOGO_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
]);

export type SitePathProblem = {
  path: string;
  reason:
    | "invalid"
    | "reserved"
    | "denied"
    | "type"
    | "too_large"
    | "video_too_large"
    | "missing_index"
    | "too_many";
};

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
// Font names land in CSS, so no quotes, semicolons, braces or escapes.
const FONT_FAMILY = /^[A-Za-z0-9][A-Za-z0-9 -]{0,79}$/;
const SitePathString = z
  .string()
  .refine((p) => normalizeSitePath(p) !== null, { message: "invalid_site_path" });
const NavHref = z.union([
  z.literal("/"),
  SitePathString,
  z.url({ protocol: /^https$/, hostname: z.regexes.domain }),
]);

export const SiteBrandSchema = z
  .object({
    tokens: z
      .object({
        primary: z.string().regex(HEX),
        background: z.string().regex(HEX),
        foreground: z.string().regex(HEX),
        accent: z.string().regex(HEX),
        fontHeading: z.string().regex(FONT_FAMILY).optional(),
        fontBody: z.string().regex(FONT_FAMILY).optional(),
      })
      .strict()
      .optional(),
    logo: SitePathString.optional(),
    nav: z
      .array(z.object({ label: z.string().min(1).max(40), href: NavHref }).strict())
      .max(8)
      .optional(),
  })
  .strict();
export type SiteBrand = z.infer<typeof SiteBrandSchema>;

export const SiteManifestSchema = z
  .object({
    kind: z.literal("kit").default("kit"),
    files: z.array(DeployFileSchema).min(1).max(SITE_LIMITS.maxFiles),
    claims: z.array(z.enum(SITE_CLAIMABLE_PATHS)).max(2).default([]),
    notFound: z.string().nullable().default(null),
    spaFallback: z.boolean().default(false),
    immutablePrefixes: z.array(z.string()).max(10).default(["/assets/"]),
    brand: SiteBrandSchema.optional(),
  })
  .strict();
export type SiteManifest = z.infer<typeof SiteManifestSchema>;
// What a Kit client sends: the API defaults `kind`, so older CLIs keep deploying.
export type SiteManifestBody = Omit<SiteManifest, "kind">;

function pathRule(path: string, claims: ReadonlySet<string>): SitePathProblem["reason"] | null {
  const lower = path.toLowerCase();
  const candidates = [servedPathOf(lower), lower];
  if (candidates.some((c) => matchesPathPrefix(c, SITE_DENIED_PATHS))) return "denied";
  for (const prefix of SITE_RESERVED_PATHS) {
    if (!candidates.some((c) => matchesPathPrefix(c, [prefix]))) continue;
    const claimable = (SITE_CLAIMABLE_PATHS as readonly string[]).includes(prefix);
    if (!claimable || !claims.has(prefix)) return "reserved";
  }
  return null;
}

function coveredRule(prefix: string): SitePathProblem["reason"] | null {
  const covers = (list: readonly string[]) => list.some((p) => `${p}/`.startsWith(prefix));
  if (covers(SITE_DENIED_PATHS)) return "denied";
  return covers(SITE_RESERVED_PATHS) ? "reserved" : null;
}

export function checkSiteManifest(m: SiteManifestBody): SitePathProblem[] {
  const problems: SitePathProblem[] = [];
  if (m.files.length > SITE_LIMITS.maxFiles) problems.push({ path: "*", reason: "too_many" });

  const claims = new Set<string>(m.claims);
  const seen = new Set<string>();
  const sizeByDigest = new Map<string, number>();
  let totalBytes = 0;
  for (const f of m.files) {
    const reason = siteFileProblem(f, seen, sizeByDigest, claims);
    if (reason) problems.push({ path: f.path, reason });
    seen.add(f.path);
    if (!sizeByDigest.has(f.sha256)) {
      sizeByDigest.set(f.sha256, f.size);
      totalBytes += f.size;
    }
  }
  if (totalBytes > SITE_LIMITS.maxTotalBytes) problems.push({ path: "*", reason: "too_large" });
  if (!seen.has("/index.html")) problems.push({ path: "/index.html", reason: "missing_index" });

  const nf = m.notFound;
  if (nf != null && (!seen.has(nf) || !nf.toLowerCase().endsWith(".html"))) {
    problems.push({ path: nf, reason: "invalid" });
  }
  const logo = m.brand?.logo;
  if (logo != null && (!seen.has(logo) || !LOGO_TYPES.has(siteContentTypeOf(logo) ?? ""))) {
    problems.push({ path: logo, reason: "invalid" });
  }
  for (const prefix of m.immutablePrefixes) {
    if (prefix === "/" || !prefix.endsWith("/") || normalizeSitePath(`${prefix}x`) === null) {
      problems.push({ path: prefix, reason: "invalid" });
      continue;
    }
    // Claims are ignored: an immutable cache header must never reach a reserved path.
    const rule = pathRule(prefix.slice(0, -1), new Set()) ?? coveredRule(prefix.toLowerCase());
    if (rule) problems.push({ path: prefix, reason: rule });
  }
  return problems;
}

/** A new upload's rules. Publish and rollback keep checkSiteManifest: stored sites stay valid. */
export function checkSiteUpload(m: SiteManifestBody): SitePathProblem[] {
  const videos = new Set(m.files.filter(isOversizedVideo).map((f) => f.path));
  const rest = checkSiteManifest(m).filter((p) => p.reason !== "too_large" || !videos.has(p.path));
  return [...rest, ...[...videos].map((path) => ({ path, reason: "video_too_large" as const }))];
}

function siteFileProblem(
  f: SiteManifestBody["files"][number],
  seen: ReadonlySet<string>,
  sizeByDigest: ReadonlyMap<string, number>,
  claims: ReadonlySet<string>,
): SitePathProblem["reason"] | null {
  if (normalizeSitePath(f.path) === null || seen.has(f.path)) return "invalid";
  if (f.path.toLowerCase().endsWith("/.html")) return "invalid";
  const declared = sizeByDigest.get(f.sha256);
  if (declared !== undefined && declared !== f.size) return "invalid";
  const rule = pathRule(f.path, claims);
  if (rule) return rule;
  if (siteContentTypeOf(f.path) === null) return "type";
  if (f.size > SITE_LIMITS.maxFileBytes) return "too_large";
  return null;
}
