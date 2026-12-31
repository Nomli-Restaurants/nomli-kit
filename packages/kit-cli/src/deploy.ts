import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import {
  ATTRIBUTION_HTML,
  checkSiteUpload,
  hasAttribution,
  type SiteManifestBody,
} from "@nomli/deploy-spec";
import { DEPLOY_TOKEN_SHAPE, type DeployClient, deployClient, problemLine } from "./client";
import { type NomliConfig, outputDir, readConfig, resolveDeployApi } from "./config";
import { CliError, childEnv, DEPLOY_TOKEN_ENV, EXIT, type Io, onBun } from "./io";
import { en, plain } from "./strings";

export const DEPLOY_FLAGS = { dir: { type: "string" }, api: { type: "string" } } as const;
export const UPLOAD_CONCURRENCY = 4;

export type SiteFile = { path: string; full: string; sha256: string; size: number };

export type CollectOptions = { onHidden?: (path: string) => void };

/** Regular files under `dir`; symlinks are refused, hidden entries skipped given `onHidden`. */
export async function collectFiles(dir: string, opts: CollectOptions = {}): Promise<SiteFile[]> {
  const root = await lstat(dir).catch(() => null);
  if (!root?.isDirectory()) throw new CliError(EXIT.problems, en.outputMissing(dir));
  const files: SiteFile[] = [];
  const refused: string[] = [];
  const walk = async (current: string) => {
    for (const name of await readdir(current)) {
      const full = join(current, name);
      const path = `/${relative(dir, full).split(sep).join("/")}`;
      if (name.startsWith(".") && opts.onHidden) {
        opts.onHidden(path);
        continue;
      }
      const info = await lstat(full);
      if (info.isSymbolicLink()) refused.push(en.symlink(path));
      else if (info.isDirectory()) await walk(full);
      else if (!info.isFile()) refused.push(en.notAFile(path));
      else {
        const bytes = await readFile(full);
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        files.push({ path, full, sha256, size: bytes.byteLength });
      }
    }
  };
  await walk(dir);
  if (refused.length > 0) throw new CliError(EXIT.problems, en.problemsFound, refused);
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export function buildManifest(files: readonly SiteFile[], config: NomliConfig): SiteManifestBody {
  return {
    files: files.map(({ path, sha256, size }) => ({ path, sha256, size })),
    claims: config.claims,
    notFound: config.notFound,
    spaFallback: config.spaFallback,
    immutablePrefixes: config.immutablePrefixes,
    ...(config.brand ? { brand: config.brand } : {}),
  };
}

const CODE = /\.(?:html|m?js)$/i;

async function requireAttribution(files: readonly SiteFile[]) {
  for (const file of files) {
    if (CODE.test(file.path) && hasAttribution(await readFile(file.full, "utf8"))) return;
  }
  throw new CliError(EXIT.problems, en.attributionMissing, en.attributionHelp(ATTRIBUTION_HTML));
}

export async function uploadMissing(
  client: DeployClient,
  id: string,
  missing: string[],
  files: SiteFile[],
) {
  const byDigest = new Map(files.map((f) => [f.sha256, f]));
  const queue = [...missing];
  for (const digest of queue) {
    if (!byDigest.has(digest))
      throw new CliError(EXIT.problems, en.unexpectedDigest(plain(digest)));
  }
  const worker = async () => {
    try {
      for (let digest = queue.shift(); digest !== undefined; digest = queue.shift()) {
        const file = byDigest.get(digest);
        if (file) await client.upload(id, digest, await readFile(file.full));
      }
    } catch (err) {
      queue.length = 0;
      throw err;
    }
  };
  await Promise.all(Array.from({ length: UPLOAD_CONCURRENCY }, worker));
}

async function build(io: Io, root: string) {
  io.out(en.building);
  const cmd = onBun ? "bun" : "npm";
  const code = await io.run(cmd, ["run", "build"], { cwd: root, env: childEnv(io.env) });
  if (code !== 0) throw new CliError(EXIT.problems, en.buildFailed(code));
}

export async function deploy(args: string[], io: Io): Promise<void> {
  const { values } = parseArgs({
    args,
    options: DEPLOY_FLAGS,
    strict: true,
    allowPositionals: false,
  });
  const token = io.env[DEPLOY_TOKEN_ENV];
  const api = resolveDeployApi(values.api, io.env);
  if (!token) throw new CliError(EXIT.auth, en.tokenMissing);
  if (!DEPLOY_TOKEN_SHAPE.test(token)) throw new CliError(EXIT.auth, en.tokenMalformed);
  const config = await readConfig(io.cwd);
  let dir: string;
  if (values.dir !== undefined) {
    dir = resolve(io.cwd, values.dir);
  } else {
    dir = await outputDir(io.cwd, config);
    await build(io, io.cwd);
  }

  const files = await collectFiles(dir);
  const manifest = buildManifest(files, config);
  const problems = checkSiteUpload(manifest);
  if (problems.length > 0) {
    const lines = problems.map((p) => problemLine(p.path, p.reason));
    throw new CliError(EXIT.problems, en.problemsFound, lines);
  }

  await requireAttribution(files);

  const client = deployClient(api, config.tenant, token);
  io.out(en.creating(files.length));
  const { id, missing } = await client.create(manifest);
  if (missing.length > 0) io.out(en.uploading(missing.length));
  await uploadMissing(client, id, missing, files);
  const done = await client.finalize(id);
  io.out(en.deployed(done.id));
  if (typeof done.previewUrl === "string") io.out(en.preview(done.previewUrl));
}
