import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import { SiteBrandSchema, SiteManifestSchema } from "@nomli/deploy-spec";
import { z } from "zod";
import { CliError, EXIT, type Env } from "./io";
import { en } from "./strings";

export const DEFAULT_DEPLOY_API = "https://api.nomli.co";
export const TENANT_SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const manifest = SiteManifestSchema.shape;

export const NomliConfigSchema = z
  .object({
    tenant: z.string().regex(TENANT_SLUG),
    apiBase: z.url({ protocol: /^https?$/ }).optional(),
    output: z.string().min(1).default("build/client"),
    claims: manifest.claims,
    notFound: manifest.notFound,
    spaFallback: manifest.spaFallback,
    immutablePrefixes: manifest.immutablePrefixes,
    brand: SiteBrandSchema.optional(),
    theme: z.object({ installId: z.uuid() }).strict().optional(),
  })
  .strict();
export type NomliConfig = z.infer<typeof NomliConfigSchema>;

export async function readConfig(root: string): Promise<NomliConfig> {
  let raw: string;
  try {
    raw = await readFile(join(root, "nomli.json"), "utf8");
  } catch {
    throw new CliError(EXIT.problems, en.configMissing(root));
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    throw new CliError(EXIT.problems, en.configInvalid((err as Error).message));
  }
  const parsed = NomliConfigSchema.safeParse(json);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"} ${i.message}`);
    throw new CliError(EXIT.problems, en.configInvalid(detail.join("; ")));
  }
  return parsed.data;
}

/** The build output, refused when nomli.json points it outside the site root. */
export async function outputDir(root: string, config: NomliConfig): Promise<string> {
  const dir = resolve(root, config.output);
  const real = await realpath(dir).catch(() => dir);
  const rel = relative(await realpath(root), real);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
    throw new CliError(EXIT.problems, en.outputOutsideRoot);
  }
  return dir;
}

const isLocalHost = (host: string) => host === "localhost" || host.endsWith(".localhost");

/** nomli.json never names the deploy API, so a site repo change cannot redirect a CI token. */
export function resolveDeployApi(flag: string | undefined, env: Env): string {
  const raw = flag || env["NOMLI_DEPLOY_API"] || DEFAULT_DEPLOY_API;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new CliError(EXIT.problems, en.badApi);
  }
  const plain = !url.username && !url.password && !url.search && !url.hash;
  if (!plain || (url.protocol !== "https:" && url.protocol !== "http:")) {
    throw new CliError(EXIT.problems, en.badApi);
  }
  if (url.protocol === "http:" && !isLocalHost(url.hostname)) {
    throw new CliError(EXIT.problems, en.insecureApi(url.origin));
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}
