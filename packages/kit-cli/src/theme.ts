import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { isOversizedVideo, SITE_LIMITS } from "@nomli/deploy-spec";
import { THEME_FILE_LIMITS, themePathKind } from "@nomli/deploy-spec";
import {
  DEPLOY_TOKEN_SHAPE,
  deployClient,
  problemLine,
  type ThemePullClient,
  type ThemeSetFile,
  themePullClient,
} from "./client";
import { type NomliConfig, readConfig, resolveDeployApi } from "./config";
import { collectFiles, uploadMissing } from "./deploy";
import { CliError, DEPLOY_TOKEN_ENV, EXIT, type Io } from "./io";
import { en, plain } from "./strings";

const DEFAULT_THEME_DIR = "theme";
const PULL_CONCURRENCY = 4;

type Session = { token: string; api: string; config: NomliConfig; installId: string; dir: string };

async function session(
  io: Io,
  values: { api?: string | undefined },
  positionals: string[],
): Promise<Session> {
  if (positionals.length > 1) throw new CliError(EXIT.problems, en.badThemeArguments);
  const token = io.env[DEPLOY_TOKEN_ENV];
  const api = resolveDeployApi(values.api, io.env);
  if (!token) throw new CliError(EXIT.auth, en.tokenMissing);
  if (!DEPLOY_TOKEN_SHAPE.test(token)) throw new CliError(EXIT.auth, en.tokenMalformed);
  const config = await readConfig(io.cwd);
  const installId = config.theme?.installId;
  if (!installId) throw new CliError(EXIT.problems, en.themeInstallMissing);
  const dir = resolve(io.cwd, positionals[0] ?? DEFAULT_THEME_DIR);
  return { token, api, config, installId, dir };
}

export async function themePush(args: string[], io: Io): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    options: { api: { type: "string" } },
    strict: true,
    allowPositionals: true,
  });
  const { token, api, config, installId, dir } = await session(io, values, positionals);
  const info = await lstat(dir).catch(() => null);
  if (!info?.isDirectory()) throw new CliError(EXIT.problems, en.themeDirMissing(dir));
  let hidden = 0;
  const found = await collectFiles(dir, { onHidden: () => hidden++ });
  if (hidden > 0) io.out(en.themeSkipped(hidden));
  const files = found.map((f) => ({ ...f, path: f.path.slice(1) }));
  if (files.length === 0) throw new CliError(EXIT.problems, en.themeNothingToPush);
  const refused = files.flatMap((f) => {
    if (themePathKind(f.path) === null) return [en.problem(plain(f.path), en.themeBadPath)];
    return isOversizedVideo(f) ? [problemLine(plain(f.path), "video_too_large")] : [];
  });
  if (refused.length > 0) throw new CliError(EXIT.problems, en.problemsFound, refused);

  const client = deployClient(api, config.tenant, token);
  io.out(en.themePushing(files.length));
  const manifest = {
    kind: "theme" as const,
    installId,
    files: files.map(({ path, sha256, size }) => ({ path, sha256, size })),
  };
  const { id, missing } = await client.create(manifest);
  if (missing.length > 0) io.out(en.uploading(missing.length));
  await uploadMissing(client, id, missing, files);
  const done = await client.finalize(id);
  io.out(en.themePushed(plain(done.id)));
}

export async function writeNoFollow(full: string, bytes: Uint8Array) {
  const flags =
    constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0);
  const handle = await open(full, flags, 0o644);
  try {
    await handle.writeFile(bytes);
  } finally {
    await handle.close();
  }
}

async function ensureRealFolder(full: string, recursive: boolean) {
  if (!(await lstat(full).catch(() => null))) {
    await mkdir(full, { recursive }).catch((err: { code?: unknown }) => {
      if (err.code !== "EEXIST") throw err;
    });
  }
  if (!(await lstat(full)).isDirectory()) {
    throw Object.assign(new Error("not a real folder"), { code: "EPARENT" });
  }
}

export async function writeInto(dir: string, path: string, bytes: Uint8Array) {
  await ensureRealFolder(dir, true);
  const parts = path.split("/");
  let current = dir;
  for (const part of parts.slice(0, -1)) {
    current = join(current, part);
    await ensureRealFolder(current, false);
  }
  await writeNoFollow(join(dir, path), bytes);
}

const sha256Of = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const sizeLimit = (path: string) =>
  themePathKind(path) === "asset" ? THEME_FILE_LIMITS.assetBytes : THEME_FILE_LIMITS.textBytes;

function listProblems(files: readonly ThemeSetFile[]): string[] {
  if (files.length > THEME_FILE_LIMITS.files) return [en.pullTooMany(THEME_FILE_LIMITS.files)];
  const seen = new Set<string>();
  const folded = new Map<string, string>();
  const folders = new Set<string>();
  const sizeByDigest = new Map<string, number>();
  const lines: string[] = [];
  let totalText = 0;
  for (const { path, sha256, size } of files) {
    const key = path.toLowerCase();
    const parts = key.split("/");
    for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join("/"));
    const known = sizeByDigest.get(sha256);
    if (themePathKind(path) === null) lines.push(en.problem(plain(path), en.themeBadPath));
    else if (parts.some((part) => part.startsWith("."))) {
      lines.push(en.problem(plain(path), en.pullHidden));
    } else if (seen.has(path)) lines.push(en.problem(plain(path), en.pullDuplicate));
    else if (folded.has(key)) lines.push(en.problem(plain(path), en.pullCaseCollision));
    else if (known !== undefined && known !== size) {
      lines.push(en.problem(plain(path), en.pullSizeConflict));
    } else if (size > sizeLimit(path)) lines.push(en.problem(plain(path), en.pullTooLarge));
    if (themePathKind(path) !== "asset") totalText += size;
    seen.add(path);
    folded.set(key, path);
    sizeByDigest.set(sha256, size);
  }
  for (const { path } of files) {
    if (folders.has(path.toLowerCase())) {
      lines.push(en.problem(plain(path), en.pullFileAndFolder));
    }
  }
  let stored = 0;
  for (const size of sizeByDigest.values()) stored += size;
  if (totalText > THEME_FILE_LIMITS.totalTextBytes || stored > SITE_LIMITS.maxTotalBytes) {
    lines.push(en.pullSetTooLarge);
  }
  return lines;
}

type EntryKind = "none" | "symlink" | "dir" | "file";

/** Existing entries a pull would touch; a symlink or a file in a folder's place is refused outright. */
async function inspectTarget(dir: string, files: readonly ThemeSetFile[]) {
  const blocked: string[] = [];
  const existing: string[] = [];
  const seen = new Map<string, EntryKind>();
  const kindAt = async (full: string): Promise<EntryKind> => {
    const known = seen.get(full);
    if (known) return known;
    const info = await lstat(full).catch(() => null);
    const kind = !info
      ? "none"
      : info.isSymbolicLink()
        ? "symlink"
        : info.isDirectory()
          ? "dir"
          : "file";
    seen.set(full, kind);
    return kind;
  };
  for (const { path } of files) {
    const chain = [dir];
    for (const part of path.split("/")) chain.push(join(chain.at(-1) ?? dir, part));
    for (const [i, full] of chain.entries()) {
      const kind = await kindAt(full);
      if (kind === "none") break;
      const last = i === chain.length - 1;
      if (kind === "symlink" || (last ? kind === "dir" : kind === "file")) {
        const why = kind === "symlink" ? en.pullSymlink : en.pullBlocked;
        blocked.push(en.problem(plain(path), why));
        break;
      }
      if (last) existing.push(path);
    }
  }
  return { blocked, existing };
}

async function fetchBlobs(
  client: ThemePullClient,
  installId: string,
  files: readonly ThemeSetFile[],
) {
  const bytes = new Map<string, Uint8Array>();
  const queued = new Set<string>();
  const queue = files.filter((f) => !queued.has(f.sha256) && queued.add(f.sha256));
  const mismatched: string[] = [];
  const worker = async () => {
    try {
      for (let f = queue.shift(); f !== undefined; f = queue.shift()) {
        const got = await client.blob(installId, f.sha256, f.size);
        if (sha256Of(got) !== f.sha256) mismatched.push(en.problem(plain(f.path), en.pullDigest));
        else bytes.set(f.sha256, got);
      }
    } catch (err) {
      queue.length = 0;
      throw err;
    }
  };
  await Promise.all(Array.from({ length: PULL_CONCURRENCY }, worker));
  return { bytes, mismatched };
}

async function checkTarget(dir: string, files: readonly ThemeSetFile[], force: boolean) {
  const { blocked, existing } = await inspectTarget(dir, files);
  if (blocked.length > 0) throw new CliError(EXIT.problems, en.pullRefused, blocked);
  if (existing.length > 0 && !force) {
    throw new CliError(
      EXIT.problems,
      en.pullExists,
      existing.map((p) => en.pathLine(plain(p))),
    );
  }
}

export async function themePull(args: string[], io: Io): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    options: { api: { type: "string" }, force: { type: "boolean" } },
    strict: true,
    allowPositionals: true,
  });
  const { token, api, config, installId, dir } = await session(io, values, positionals);
  const client = themePullClient(api, config.tenant, token);
  const { files } = await client.list(installId);
  if (files.length === 0) {
    io.out(en.pullEmpty);
    return;
  }
  const listed = listProblems(files);
  if (listed.length > 0) throw new CliError(EXIT.problems, en.pullRefused, listed);
  await checkTarget(dir, files, values.force === true);
  const { bytes, mismatched } = await fetchBlobs(client, installId, files);
  if (mismatched.length > 0) throw new CliError(EXIT.problems, en.pullRefused, mismatched);
  await checkTarget(dir, files, values.force === true);
  let current = "";
  try {
    for (const { path, sha256 } of files) {
      current = path;
      await writeInto(dir, path, bytes.get(sha256) ?? new Uint8Array());
    }
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    const why = typeof code === "string" ? plain(code) : "error";
    throw new CliError(EXIT.problems, en.pullWriteFailed(plain(current), why));
  }
  io.out(en.pullDone(files.length, dir));
}
