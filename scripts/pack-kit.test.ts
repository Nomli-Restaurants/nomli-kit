import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Manifest, PUBLIC_PACKAGES, publicManifest, strayFiles } from "./pack-kit";

const PACKAGES = join(import.meta.dir, "..", "packages");
const read = (name: string) =>
  JSON.parse(readFileSync(join(PACKAGES, name, "package.json"), "utf8")) as Manifest;
const manifests = PUBLIC_PACKAGES.map(read);
const versions = new Map(manifests.map((m) => [m.name, m.version]));

test("the packed manifests carry no workspace range, source entry or script", () => {
  for (const pkg of manifests) {
    const text = JSON.stringify(publicManifest(pkg, versions));
    expect(text).not.toContain("workspace:");
    expect(text).not.toContain("src/");
    expect(text).not.toContain('"scripts"');
    expect(text).not.toContain('"devDependencies"');
  }
});

test("a dependency on a private package is refused", () => {
  const pkg = {
    name: "x",
    version: "1.0.0",
    dependencies: { "@acme/internal": "workspace:*" },
  };
  expect(() => publicManifest(pkg, versions)).toThrow("not public");
  expect(() => publicManifest({ name: "x", version: "1.0.0", private: true }, versions)).toThrow(
    "is private",
  );
});

test("every public package is licensed and refuses a direct npm publish", () => {
  for (const [i, name] of PUBLIC_PACKAGES.entries()) {
    expect(manifests[i]?.["license"]).toBe("MIT");
    expect(manifests[i]?.scripts?.["prepublishOnly"]).toContain("exit 1");
    expect(readFileSync(join(PACKAGES, name, "LICENSE"), "utf8")).toContain("(c) 2026 Nomli");
    expect(existsSync(join(PACKAGES, name, "README.md"))).toBe(true);
  }
});

test("only the kit packages are public", () => {
  const open = readdirSync(PACKAGES).filter(
    (name) => existsSync(join(PACKAGES, name, "package.json")) && read(name).private !== true,
  );
  expect(open.sort()).toEqual([...PUBLIC_PACKAGES].sort());
});

test("source, tests, env files and undeclared files do not ship", () => {
  const files = ["package.json", "dist/a.js", "dist/a.d.ts", "template/app/root.tsx"];
  expect(strayFiles(files, ["dist", "template"])).toEqual([]);
  const bad = [
    "dist/a.ts",
    "dist/a.test.js",
    "template/.env.local",
    "template/.turbo/a.log",
    "src/a.js",
  ];
  expect(strayFiles(bad, ["dist", "template"])).toEqual(bad);
});
