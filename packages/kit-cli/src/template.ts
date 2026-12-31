import { cp, readFile, rename, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

export const TEMPLATE_SKIP = new Set([
  "node_modules",
  "build",
  "dist",
  ".react-router",
  ".turbo",
  "tests",
]);

type Manifest = {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

/** npm pack drops .gitignore files, so the template carries it under this name. */
export const GITIGNORE_AS_PACKED = "_gitignore";

/** The starter names its build this so a build of every package skips it; a site runs it as build. */
const SITE_BUILD = "build:site";

/** The starter readme keeps notes for contributors below this line. */
export const REPO_ONLY = "<!-- repo only -->";

const isWorkspace = (v: string) => v.startsWith("workspace:");

/** Copies the starter without installs, build output or its own tests. */
export async function copyTemplate(from: string, to: string, kitVersion: string) {
  await cp(from, to, {
    recursive: true,
    force: true,
    filter: (src) => !TEMPLATE_SKIP.has(basename(src)) && !basename(src).startsWith(".env"),
  });
  await rename(join(to, ".gitignore"), join(to, GITIGNORE_AS_PACKED)).catch(() => {});
  const file = join(to, "package.json");
  const pkg = JSON.parse(await readFile(file, "utf8")) as Manifest;
  pkg.name = "nomli-site";
  for (const [name, range] of Object.entries(pkg.dependencies ?? {})) {
    if (isWorkspace(range) && pkg.dependencies) pkg.dependencies[name] = `^${kitVersion}`;
  }
  for (const [name, range] of Object.entries(pkg.devDependencies ?? {})) {
    if (isWorkspace(range)) delete pkg.devDependencies?.[name];
  }
  for (const name of ["test", "lint"]) delete pkg.scripts?.[name];
  if (pkg.scripts?.[SITE_BUILD]) {
    pkg.scripts["build"] = pkg.scripts[SITE_BUILD];
    delete pkg.scripts[SITE_BUILD];
  }
  await writeFile(file, `${JSON.stringify(pkg, null, 2)}\n`);
  const readme = join(to, "README.md");
  const text = await readFile(readme, "utf8").catch(() => null);
  if (text !== null) await writeFile(readme, `${text.split(REPO_ONLY)[0]?.trimEnd()}\n`);
}
