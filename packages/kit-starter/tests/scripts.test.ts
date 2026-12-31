import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const pkg = await Bun.file(join(import.meta.dir, "..", "package.json")).json();

test("the starter has no build script for a build of every package to run", () => {
  expect(pkg.scripts.build).toBeUndefined();
  expect(pkg.scripts["build:site"]).toBe("react-router build");
});

test("the readme says the repo starter builds as build:site", () => {
  const readme = readFileSync(join(import.meta.dir, "..", "README.md"), "utf8");
  expect(readme).toContain("`build:site`");
});

test("the starter declares the node types its vite config needs", async () => {
  const { compilerOptions } = await Bun.file(join(import.meta.dir, "..", "tsconfig.json")).json();
  expect(compilerOptions.types).toContain("node");
  expect(pkg.devDependencies["@types/node"]).toBeDefined();
});
