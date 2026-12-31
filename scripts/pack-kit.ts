#!/usr/bin/env bun
/** Builds the public Kit packages and packs them: bun scripts/pack-kit.ts <out dir> */
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = join(import.meta.dir, "..");

/** In dependency order. */
export const PUBLIC_PACKAGES = ["deploy-spec", "storefront-api", "kit", "kit-cli"] as const;

export type Manifest = {
  name: string;
  version: string;
  private?: boolean;
  files?: string[];
  main?: string;
  types?: string;
  exports?: Record<string, string>;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [field: string]: unknown;
};

const built = (path: string, ext: string) =>
  path.replace(/^(\.\/)?src\//, "./dist/").replace(/\.tsx?$/, ext);

/** The manifest npm gets: built entry points, released versions, nothing for this repo only. */
export function publicManifest(pkg: Manifest, versions: ReadonlyMap<string, string>): Manifest {
  if (pkg.private) throw new Error(`${pkg.name} is private`);
  const { scripts: _scripts, devDependencies: _dev, ...out } = pkg;
  if (out.main) out.main = built(out.main, ".js");
  if (out.types) out.types = built(out.types, ".d.ts");
  const dependencies: Record<string, string> = {};
  for (const [name, range] of Object.entries(pkg.dependencies ?? {})) {
    if (!range.startsWith("workspace:")) dependencies[name] = range;
    else {
      const version = versions.get(name);
      if (!version) throw new Error(`${pkg.name} depends on ${name}, which is not public`);
      dependencies[name] = `^${version}`;
    }
  }
  if (pkg.dependencies) out.dependencies = dependencies;
  if (!pkg.exports) return out;
  const entries = Object.entries(pkg.exports).map(([key, path]) => [
    key,
    /\.tsx?$/.test(path) ? { types: built(path, ".d.ts"), default: built(path, ".js") } : path,
  ]);
  return { ...out, exports: Object.fromEntries(entries) };
}

const ALWAYS = ["package.json", "README.md", "LICENSE"];

/** Packed files that must not ship: outside the declared list, or source outside the template. */
export function strayFiles(files: readonly string[], declared: readonly string[]): string[] {
  const allowed = (f: string) =>
    ALWAYS.includes(f) || declared.some((d) => f === d || f.startsWith(`${d}/`));
  const source = (f: string) =>
    !f.startsWith("template/") && /\.tsx?$/.test(f) && !f.endsWith(".d.ts");
  return files.filter((f) => !allowed(f) || source(f) || /\.test\.|(^|\/)\.(env|turbo)/.test(f));
}

async function run(cmd: string[], cwd: string): Promise<string> {
  const child = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "inherit" });
  const out = await new Response(child.stdout).text();
  if ((await child.exited) !== 0) throw new Error(`${cmd.join(" ")} failed in ${cwd}\n${out}`);
  return out;
}

async function pack(outDir: string) {
  const dirOf = (name: string) => join(ROOT, "packages", name);
  const read = async (name: string) =>
    JSON.parse(await readFile(join(dirOf(name), "package.json"), "utf8")) as Manifest;
  const manifests = await Promise.all(PUBLIC_PACKAGES.map(read));
  const versions = new Map(manifests.map((m) => [m.name, m.version]));
  const work = await mkdtemp(join(tmpdir(), "nomli-kit-pack-"));
  await mkdir(outDir, { recursive: true });
  try {
    for (const [i, name] of PUBLIC_PACKAGES.entries()) {
      const pkg = manifests[i] as Manifest;
      const from = dirOf(name);
      const declared = pkg.files ?? [];
      await rm(join(from, "dist"), { recursive: true, force: true });
      await run(["bun", "run", pkg.scripts?.["build:npm"] ? "build:npm" : "build"], from);
      if (pkg.scripts?.["template"]) await run(["bun", "run", "template"], from);
      const stage = join(work, name);
      for (const path of [...declared, "README.md", "LICENSE"]) {
        await cp(join(from, path), join(stage, path), { recursive: true });
      }
      const manifest = publicManifest(pkg, versions);
      await writeFile(join(stage, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
      const files = (await readdir(stage, { recursive: true, withFileTypes: true }))
        .filter((e) => e.isFile())
        .map((e) => join(e.parentPath, e.name).slice(stage.length + 1));
      const stray = strayFiles(files, declared);
      if (stray.length > 0) throw new Error(`${name} would ship ${stray.join(", ")}`);
      const file = (
        await run(["npm", "pack", "--silent", "--pack-destination", outDir], stage)
      ).trim();
      console.log(join(outDir, file));
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const out = process.argv[2];
  if (!out) {
    console.error("usage: bun scripts/pack-kit.ts <out dir>");
    process.exit(1);
  }
  await pack(resolve(out));
}
