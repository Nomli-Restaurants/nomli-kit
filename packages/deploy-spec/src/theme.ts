import { z } from "zod";
import { DeployFileSchema } from "./file.ts";
import { SITE_LIMITS } from "./site.ts";

const PAGE_HANDLE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const FIXED_KEYS = ["home", "about", "locations", "404"] as const;
const FIXED_HANDLES: readonly string[] = ["about", "locations", "sitemap.xml", "robots.txt"];

export type TemplateKey = (typeof FIXED_KEYS)[number] | `page.${string}`;

export const TemplateKeySchema = z.custom<TemplateKey>(
  (key) =>
    typeof key === "string" &&
    ((FIXED_KEYS as readonly string[]).includes(key) ||
      (key.startsWith("page.") &&
        PAGE_HANDLE.test(key.slice(5)) &&
        !FIXED_HANDLES.includes(key.slice(5)))),
  { message: "not a theme template key" },
);

export const THEME_FILE_LIMITS = {
  files: 400,
  textBytes: 512 * 1024,
  totalTextBytes: 8 * 1024 * 1024,
  // Every file read as text, text assets included.
  totalLoadTextBytes: 16 * 1024 * 1024,
  assetBytes: 5 * 1024 * 1024,
  videoBytes: SITE_LIMITS.maxVideoBytes,
};

export type ThemePathKind =
  | "layout"
  | "template"
  | "section"
  | "snippet"
  | "asset"
  | "locale"
  | "style-variation"
  | "mobile"
  | "manifest";

const SEGMENT = /^[A-Za-z0-9._-]+$/;
const LOCALE_FILE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*(?:\.default)?\.json$/;

function stemOf(name: string, ext: string): string | null {
  return name.endsWith(ext) && name.length > ext.length ? name.slice(0, -ext.length) : null;
}

export function themePathKind(path: string): ThemePathKind | null {
  if (path === "theme.json") return "manifest";
  const segments = path.split("/");
  if (segments.some((s) => s === "" || s === "." || s === "..")) return null;
  if (!segments.every((s) => SEGMENT.test(s))) return null;
  const [dir, name] = segments;
  if (dir === undefined || name === undefined) return null;
  if (dir === "assets") return "asset";
  if (segments.length !== 2) return null;
  switch (dir) {
    case "layout":
      return stemOf(name, ".liquid") ? "layout" : null;
    case "sections":
      return stemOf(name, ".liquid") ? "section" : null;
    case "snippets":
      return stemOf(name, ".liquid") ? "snippet" : null;
    case "templates": {
      const stem = stemOf(name, ".json");
      return stem !== null && TemplateKeySchema.safeParse(stem).success ? "template" : null;
    }
    case "locales":
      return LOCALE_FILE.test(name) ? "locale" : null;
    case "style-variations":
      return stemOf(name, ".json") ? "style-variation" : null;
    case "mobile":
      return stemOf(name, ".json") ? "mobile" : null;
    default:
      return null;
  }
}

export const THEME_UPLOAD_MAX_FILES = THEME_FILE_LIMITS.files;

export const ThemeManifestUploadSchema = z
  .object({
    kind: z.literal("theme"),
    installId: z.uuid(),
    files: z.array(DeployFileSchema).max(THEME_UPLOAD_MAX_FILES),
  })
  .strict();
export type ThemeManifestUpload = z.infer<typeof ThemeManifestUploadSchema>;
