import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyTemplate } from "./template";

let dir: string;
let from: string;
let to: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "kit-template-"));
  from = join(dir, "starter");
  to = join(dir, "template");
  for (const d of [
    "node_modules/x",
    "build/client",
    ".react-router/types",
    ".turbo",
    "tests",
    "app",
  ]) {
    await mkdir(join(from, d), { recursive: true });
    await writeFile(join(from, d, "f.txt"), "x");
  }
  await writeFile(join(from, ".gitignore"), "build/");
  await writeFile(join(from, ".env.local"), "SECRET=1");
  await writeFile(
    join(from, "package.json"),
    JSON.stringify({
      scripts: { "build:site": "b", test: "t", lint: "l" },
      dependencies: { "@nomli/kit": "workspace:*", react: "^19.2.5" },
      devDependencies: { "@acme/internal": "workspace:*", "@types/react": "^19.2.0" },
    }),
  );
});
afterEach(() => rm(dir, { recursive: true, force: true }));

test("the template copy excludes node_modules and build output", async () => {
  await copyTemplate(from, to, "1.2.3");
  const entries = await readdir(to);
  expect(entries).toContain("app");
  for (const skipped of [
    "node_modules",
    "build",
    ".react-router",
    ".turbo",
    "tests",
    ".env.local",
  ]) {
    expect(entries).not.toContain(skipped);
  }
});

test("the template copy stores the gitignore under a name npm pack keeps", async () => {
  await copyTemplate(from, to, "1.2.3");
  const entries = await readdir(to);
  expect(entries).toContain("_gitignore");
  expect(entries).not.toContain(".gitignore");
});

test("the template copy resolves workspace ranges and drops workspace dev dependencies", async () => {
  await copyTemplate(from, to, "1.2.3");
  const pkg = JSON.parse(await readFile(join(to, "package.json"), "utf8"));
  expect(pkg.dependencies["@nomli/kit"]).toBe("^1.2.3");
  expect(pkg.dependencies.react).toBe("^19.2.5");
  expect(pkg.devDependencies["@acme/internal"]).toBeUndefined();
  expect(pkg.devDependencies["@types/react"]).toBe("^19.2.0");
  expect(pkg.scripts.test).toBeUndefined();
  expect(pkg.scripts.lint).toBeUndefined();
});

test("the template copy names the site build script build", async () => {
  await copyTemplate(from, to, "1.2.3");
  const pkg = JSON.parse(await readFile(join(to, "package.json"), "utf8"));
  expect(pkg.scripts.build).toBe("b");
  expect(pkg.scripts["build:site"]).toBeUndefined();
});

test("the template copy is named as a site and leaves out the repo notes", async () => {
  await writeFile(join(from, "README.md"), "# Starter\n\n<!-- repo only -->\nrepo notes\n");
  await copyTemplate(from, to, "1.2.3");
  const pkg = JSON.parse(await readFile(join(to, "package.json"), "utf8"));
  expect(pkg.name).toBe("nomli-site");
  expect(await readFile(join(to, "README.md"), "utf8")).toBe("# Starter\n");
});
