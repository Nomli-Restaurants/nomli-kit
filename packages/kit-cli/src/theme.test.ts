import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { ATTRIBUTION_HTML, SITE_LIMITS } from "@nomli/deploy-spec";
import { THEME_FILE_LIMITS } from "@nomli/deploy-spec";
import { runCli } from "./cli";
import { writeInto, writeNoFollow } from "./theme";
import { fakeApi, memoryIo, problem, type Seen, TOKEN, tempTree } from "./test-support";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const ID = "0b7e2c55-6a3f-4c1e-9d2a-5f8e7c6b4a31";
const INSTALL = "7d1f3c2a-9b4e-4a60-8c15-2e6f0a9b3d77";
const BASE = "/site-deploy/v1/tenants/demo-cafe";
const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

const withToken = { NOMLI_DEPLOY_TOKEN: TOKEN };
const config = { tenant: "demo-cafe", theme: { installId: INSTALL } };

function themeRepo(files: Record<string, string>, cfg: object = config) {
  const tree: Record<string, string> = { "nomli.json": JSON.stringify(cfg) };
  for (const [path, body] of Object.entries(files)) tree[`theme/${path}`] = body;
  return tempTree(tree);
}

function pushApi(
  missing: (digests: string[]) => string[],
  finalized: object = { id: ID, previewUrl: null },
) {
  const api = fakeApi((req, seen: Seen) => {
    const path = new URL(req.url).pathname;
    if (req.method === "POST" && path === `${BASE}/deployments`) {
      const manifest = JSON.parse(new TextDecoder().decode(seen.body)) as {
        files: { sha256: string }[];
      };
      return Response.json(
        { id: ID, missing: missing(manifest.files.map((f) => f.sha256)) },
        { status: 201 },
      );
    }
    if (req.method === "PUT" && path.startsWith(`${BASE}/blobs/`)) {
      return Response.json({ sha256: path.split("/").pop(), stored: true });
    }
    if (req.method === "POST" && path === `${BASE}/deployments/${ID}/finalize`) {
      return Response.json(finalized);
    }
    return problem(404, "not_found");
  });
  stops.push(api.stop);
  return api;
}

type Listed = { path: string; sha256: string; size: number };

function pullApi(
  blobs: Record<string, string>,
  listed?: Listed[],
  tamper: object = {},
  onBlob?: (digest: string) => Response | undefined,
) {
  const files: Listed[] =
    listed ??
    Object.entries(blobs).map(([path, body]) => ({
      path,
      sha256: sha(body),
      size: Buffer.byteLength(body),
    }));
  const byDigest = new Map(Object.values(blobs).map((b) => [sha(b), b]));
  const api = fakeApi((req) => {
    const path = new URL(req.url).pathname;
    const root = `${BASE}/themes/${INSTALL}/files`;
    if (req.method === "GET" && path === root) {
      return Response.json({ deploymentId: files.length > 0 ? ID : null, files });
    }
    if (req.method === "GET" && path.startsWith(`${root}/`)) {
      const digest = path.split("/").pop() ?? "";
      const custom = onBlob?.(digest);
      if (custom) return custom;
      const body = (tamper as Record<string, string>)[digest] ?? byDigest.get(digest);
      return body === undefined
        ? problem(404, "site_deploy.blob_not_found")
        : new Response(body, { headers: { "content-type": "application/octet-stream" } });
    }
    return problem(404, "not_found");
  });
  stops.push(api.stop);
  return api;
}

const push = (api: string, ...extra: string[]) => ["theme", "push", ...extra, "--api", api];
const pull = (api: string, ...extra: string[]) => ["theme", "pull", ...extra, "--api", api];

describe("theme push", () => {
  test("a video over the limit is named with the limit and nothing is sent", async () => {
    const api = pushApi((digests) => digests);
    const big = "x".repeat(THEME_FILE_LIMITS.videoBytes + 1);
    const { io, text } = memoryIo(themeRepo({ "assets/hero.webm": big }), withToken);
    expect(await runCli(push(api.url), io)).toBe(1);
    expect(text()).toContain("assets/hero.webm: this video is over the 4 MiB limit for one video");
    expect(api.seen).toEqual([]);
  });

  test("theme push sends kind theme", async () => {
    const api = pushApi(() => [sha("<h1>hero</h1>")]);
    const root = themeRepo({
      "sections/hero.liquid": "<h1>hero</h1>",
      "assets/theme.css": "a{}",
    });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(push(api.url), io)).toBe(0);
    const manifest = JSON.parse(new TextDecoder().decode(api.seen[0]?.body));
    expect(manifest.kind).toBe("theme");
    expect(manifest.installId).toBe(INSTALL);
    expect(manifest.files).toEqual([
      { path: "assets/theme.css", sha256: sha("a{}"), size: 3 },
      { path: "sections/hero.liquid", sha256: sha("<h1>hero</h1>"), size: 13 },
    ]);
    const puts = api.seen.filter((s) => s.method === "PUT");
    expect(puts.map((p) => p.path)).toEqual([
      `${BASE}/blobs/${sha("<h1>hero</h1>")}?deployment=${ID}`,
    ]);
    expect(api.seen.at(-1)?.path).toBe(`${BASE}/deployments/${ID}/finalize`);
    expect(text()).toContain(ID);
  });

  test("theme push refuses a bad path before uploading", async () => {
    const api = pushApi(() => []);
    const root = themeRepo({ "sections/hero.liquid": "x", "notes.txt": "n", "a b/c.liquid": "c" });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(push(api.url), io)).toBe(1);
    expect(api.seen).toEqual([]);
    expect(text()).toContain("notes.txt");
    expect(text()).toContain("a b/c.liquid");
  });

  test("theme push with a null previewUrl prints no preview line", async () => {
    const api = pushApi(() => [], { id: ID, previewUrl: null });
    const { io, text } = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
    expect(await runCli(push(api.url), io)).toBe(0);
    expect(text()).not.toContain("Preview");
  });

  test("theme push needs the install id in nomli.json", async () => {
    const api = pushApi(() => []);
    const root = themeRepo({ "sections/hero.liquid": "x" }, { tenant: "demo-cafe" });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(push(api.url), io)).toBe(1);
    expect(api.seen).toEqual([]);
    expect(text()).toContain("theme.installId");
  });

  test("theme push of an empty folder sends nothing", async () => {
    const api = pushApi(() => []);
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    mkdirSync(join(root, "theme"));
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(push(api.url), io)).toBe(1);
    expect(api.seen).toEqual([]);
    expect(text()).toContain("Nothing to push");
  });

  test("a rejected theme prints every lint and scan finding", async () => {
    const api = fakeApi(() =>
      problem(422, "site_deploy.theme_rejected", {
        lint: [
          { path: "sections/hero.liquid", line: 12, rule: "script.inline", severity: "error" },
          { path: "layout/theme.liquid", line: 3, rule: "url.unescaped", severity: "warning" },
        ],
        scan: [
          {
            path: "assets/app.js",
            rule: "secret.committed",
            severity: "block",
            detail: "AWS key committed in the file",
          },
        ],
      }),
    );
    stops.push(api.stop);
    const { io, lines } = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
    expect(await runCli(push(api.url), io)).toBe(1);
    expect(lines).toContain("  sections/hero.liquid:12 script.inline (error)");
    expect(lines).toContain("  layout/theme.liquid:3 url.unescaped (warning)");
    expect(lines).toContain(
      "  assets/app.js secret.committed (block): AWS key committed in the file",
    );
  });

  test("a too large set is explained", async () => {
    const api = fakeApi(() =>
      problem(422, "site_deploy.manifest_invalid", {
        problems: [{ path: "*", reason: "too_large" }],
      }),
    );
    stops.push(api.stop);
    const { io, text } = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
    expect(await runCli(push(api.url), io)).toBe(1);
    expect(text()).toContain("over the size limits");
    expect(text()).not.toContain("*:");
  });

  test("a seed problem names its section, block and setting", async () => {
    const api = fakeApi(() =>
      problem(422, "site_deploy.manifest_invalid", {
        problems: [
          {
            path: "sections/hero.liquid",
            reason: "image_seed",
            sectionId: "hero",
            blockId: "slide",
            settingId: "image",
          },
        ],
      }),
    );
    stops.push(api.stop);
    const { io, text } = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
    expect(await runCli(push(api.url), io)).toBe(1);
    expect(text()).toContain(
      "sections/hero.liquid: image_seed (section hero, block slide, setting image)",
    );
  });

  test("an install the api does not know is explained", async () => {
    const api = fakeApi(() => problem(404, "themes.install_not_found"));
    stops.push(api.stop);
    const { io, text } = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
    expect(await runCli(push(api.url), io)).toBe(1);
    expect(text()).toContain("theme.installId");
  });

  test("the token never appears in output", async () => {
    const refused = fakeApi(() => problem(401, "site_deploy.token_invalid"));
    const rejected = fakeApi(() =>
      problem(422, "site_deploy.theme_rejected", {
        lint: [{ path: "sections/hero.liquid", line: 1, rule: "r", severity: "error" }],
        scan: [],
      }),
    );
    stops.push(refused.stop, rejected.stop);
    for (const api of [refused, rejected]) {
      const { io, text } = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
      await runCli(push(api.url), io);
      expect(text()).not.toContain(TOKEN.slice(9, 20));
    }
    for (const args of [push("http://localhost:9", TOKEN), pull("http://localhost:9", TOKEN)]) {
      const { io, text } = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
      expect(await runCli(args, io)).not.toBe(0);
      expect(text()).not.toContain(TOKEN.slice(9, 20));
    }
  });

  test("kit deploy is unchanged", async () => {
    const api = fakeApi((req, seen) => {
      const path = new URL(req.url).pathname;
      if (path === `${BASE}/deployments` && req.method === "POST") {
        return Response.json({ id: ID, missing: [] }, { status: 201 });
      }
      if (path.endsWith("/finalize"))
        return Response.json({ id: ID, previewUrl: "https://p.test/x" });
      return problem(404, seen.path);
    });
    stops.push(api.stop);
    const root = tempTree({
      "nomli.json": JSON.stringify(config),
      "build/client/powered.js": ATTRIBUTION_HTML,
      "build/client/index.html": "a",
    });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(["kit", "deploy", "--dir", "build/client", "--api", api.url], io)).toBe(0);
    const manifest = JSON.parse(new TextDecoder().decode(api.seen[0]?.body));
    expect("kind" in manifest).toBe(false);
    expect(manifest.files[0].path).toBe("/index.html");
    expect(text()).toContain("Preview: https://p.test/x");
  });
});

describe("theme pull", () => {
  test("a draft video over the push limit still pulls", async () => {
    const body = "x".repeat(THEME_FILE_LIMITS.videoBytes + 1);
    const api = pullApi({ "assets/hero.mp4": body });
    const root = themeRepo({});
    expect(await runCli(pull(api.url), memoryIo(root, withToken).io)).toBe(0);
    expect(readFileSync(join(root, "theme/assets/hero.mp4")).byteLength).toBe(body.length);
  });

  test("theme pull writes the child set into the folder", async () => {
    const api = pullApi({
      "sections/hero.liquid": "<h1>hero</h1>",
      "assets/theme.css": "a{}",
    });
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(pull(api.url), io)).toBe(0);
    expect(readFileSync(join(root, "theme/sections/hero.liquid"), "utf8")).toBe("<h1>hero</h1>");
    expect(readFileSync(join(root, "theme/assets/theme.css"), "utf8")).toBe("a{}");
    expect(text()).toContain("2");
  });

  test("theme pull writes into a named folder", async () => {
    const api = pullApi({ "sections/hero.liquid": "x" });
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    expect(await runCli(pull(api.url, "out"), memoryIo(root, withToken).io)).toBe(0);
    expect(existsSync(join(root, "out/sections/hero.liquid"))).toBe(true);
  });

  test("theme pull refuses a ../ path from the server and writes nothing", async () => {
    const good = { path: "sections/hero.liquid", sha256: sha("ok"), size: 2 };
    for (const bad of [
      "../evil.liquid",
      "/abs/evil.liquid",
      "sections/../../evil.liquid",
      "notes.txt",
    ]) {
      const api = pullApi({ "sections/hero.liquid": "ok", [bad]: "bad" }, [
        good,
        { path: bad, sha256: sha("bad"), size: 3 },
      ]);
      const root = tempTree({ "nomli.json": JSON.stringify(config) });
      const { io, text } = memoryIo(root, withToken);
      expect(await runCli(pull(api.url), io)).toBe(1);
      expect(existsSync(join(root, "theme"))).toBe(false);
      expect(existsSync(join(root, "evil.liquid"))).toBe(false);
      expect(text()).toContain(bad);
      expect(api.seen.filter((s) => s.path.includes("/files/"))).toEqual([]);
    }
  });

  test("theme pull refuses a path the server lists twice", async () => {
    const entry = { path: "sections/hero.liquid", sha256: sha("one"), size: 3 };
    const api = pullApi({ "sections/hero.liquid": "one" }, [entry, { ...entry }]);
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    expect(await runCli(pull(api.url), memoryIo(root, withToken).io)).toBe(1);
    expect(existsSync(join(root, "theme"))).toBe(false);
  });

  test("theme pull refuses a blob whose bytes do not match its sha256", async () => {
    const api = pullApi(
      { "sections/hero.liquid": "genuine", "assets/theme.css": "a{}" },
      undefined,
      { [sha("genuine")]: "forged!" },
    );
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(pull(api.url), io)).toBe(1);
    expect(existsSync(join(root, "theme"))).toBe(false);
    expect(text()).toContain("sections/hero.liquid");
  });

  test("theme pull refuses to overwrite an existing file without --force and writes nothing", async () => {
    const api = pullApi({ "sections/hero.liquid": "new", "assets/theme.css": "a{}" });
    const root = tempTree({
      "nomli.json": JSON.stringify(config),
      "theme/sections/hero.liquid": "mine",
    });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(pull(api.url), io)).toBe(1);
    expect(readFileSync(join(root, "theme/sections/hero.liquid"), "utf8")).toBe("mine");
    expect(existsSync(join(root, "theme/assets/theme.css"))).toBe(false);
    expect(text()).toContain("sections/hero.liquid");
    expect(text()).toContain("--force");
  });

  test("theme pull --force overwrites existing files", async () => {
    const api = pullApi({ "sections/hero.liquid": "new" });
    const root = tempTree({
      "nomli.json": JSON.stringify(config),
      "theme/sections/hero.liquid": "mine",
    });
    expect(await runCli(pull(api.url, "--force"), memoryIo(root, withToken).io)).toBe(0);
    expect(readFileSync(join(root, "theme/sections/hero.liquid"), "utf8")).toBe("new");
  });

  test("theme pull of an empty set writes nothing and says so", async () => {
    const api = pullApi({});
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(pull(api.url), io)).toBe(0);
    expect(existsSync(join(root, "theme"))).toBe(false);
    expect(text()).toContain("no child files");
  });

  test("theme pull refuses a symlink in the way, even with --force", async () => {
    const api = pullApi({ "sections/hero.liquid": "new" });
    const root = tempTree({ "nomli.json": JSON.stringify(config), "outside/keep.txt": "k" });
    mkdirSync(join(root, "theme"));
    symlinkSync(join(root, "outside"), join(root, "theme/sections"));
    expect(await runCli(pull(api.url, "--force"), memoryIo(root, withToken).io)).toBe(1);
    expect(existsSync(join(root, "outside/hero.liquid"))).toBe(false);

    const root2 = tempTree({ "nomli.json": JSON.stringify(config), "elsewhere.txt": "e" });
    mkdirSync(join(root2, "theme/sections"), { recursive: true });
    symlinkSync(join(root2, "elsewhere.txt"), join(root2, "theme/sections/hero.liquid"));
    expect(await runCli(pull(api.url, "--force"), memoryIo(root2, withToken).io)).toBe(1);
    expect(readFileSync(join(root2, "elsewhere.txt"), "utf8")).toBe("e");
  });

  test("theme pull refuses a folder that is a symlink", async () => {
    const api = pullApi({ "sections/hero.liquid": "new" });
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    mkdirSync(join(root, "real"));
    symlinkSync(join(root, "real"), join(root, "theme"));
    expect(await runCli(pull(api.url), memoryIo(root, withToken).io)).toBe(1);
    expect(existsSync(join(root, "real/sections"))).toBe(false);
  });

  test("theme pull refuses a file where a folder is needed", async () => {
    const api = pullApi({ "sections/hero.liquid": "new", "assets/theme.css": "a{}" });
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    mkdirSync(join(root, "theme"));
    writeFileSync(join(root, "theme/sections"), "a file");
    expect(await runCli(pull(api.url, "--force"), memoryIo(root, withToken).io)).toBe(1);
    expect(existsSync(join(root, "theme/assets"))).toBe(false);
  });

  test("a missing install is explained on pull", async () => {
    const api = fakeApi(() => problem(404, "themes.install_not_found"));
    stops.push(api.stop);
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(pull(api.url), io)).toBe(1);
    expect(text()).toContain("theme.installId");
  });
});

describe("theme group", () => {
  test("theme help prints the theme usage", async () => {
    const { io, text } = memoryIo(tempTree({}));
    expect(await runCli(["theme", "help"], io)).toBe(0);
    expect(text()).toContain("nomli theme <command>");
  });

  test("an unknown theme command exits 1", async () => {
    const { io } = memoryIo(tempTree({}));
    expect(await runCli(["theme", "launch"], io)).toBe(1);
  });
});

const blobRequests = (api: { seen: Seen[] }) => api.seen.filter((s) => s.path.includes("/files/"));
const entryOf = (path: string, body: string, size = Buffer.byteLength(body)) => ({
  path,
  sha256: sha(body),
  size,
});

describe("theme pull list checks", () => {
  test("theme pull refuses a path that is also a folder prefix, before any download", async () => {
    const api = pullApi({ "assets/x": "f", "assets/x/y.css": "g" });
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(pull(api.url), io)).toBe(1);
    expect(existsSync(join(root, "theme"))).toBe(false);
    expect(blobRequests(api)).toEqual([]);
    expect(text()).toContain("  assets/x: ");
  });

  test("theme pull refuses case-insensitive collisions and prefixes", async () => {
    for (const bodies of [
      { "assets/Logo.css": "a", "assets/logo.css": "b" },
      { "assets/X": "a", "assets/x/y.css": "b" },
      { "assets/x": "a", "assets/X/y.css": "b" },
    ]) {
      const api = pullApi(bodies);
      const root = tempTree({ "nomli.json": JSON.stringify(config) });
      expect(await runCli(pull(api.url), memoryIo(root, withToken).io)).toBe(1);
      expect(existsSync(join(root, "theme"))).toBe(false);
      expect(blobRequests(api)).toEqual([]);
    }
  });

  test("theme pull turns a filesystem error into a plain refusal", async () => {
    const api = pullApi({ "sections/hero.liquid": "new" });
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    mkdirSync(join(root, "theme"));
    chmodSync(join(root, "theme"), 0o555);
    try {
      const { io, text } = memoryIo(root, withToken);
      expect(await runCli(pull(api.url), io)).toBe(1);
      expect(text()).toContain("Could not write");
      expect(text()).toContain("EACCES");
    } finally {
      chmodSync(join(root, "theme"), 0o755);
    }
  });

  test("theme pull refuses a listing over the file limit before downloading", async () => {
    const listed = Array.from({ length: THEME_FILE_LIMITS.files + 1 }, (_, i) =>
      entryOf(`assets/f${i}.css`, "a"),
    );
    const api = pullApi({ "assets/f0.css": "a" }, listed);
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(pull(api.url), io)).toBe(1);
    expect(blobRequests(api)).toEqual([]);
    expect(existsSync(join(root, "theme"))).toBe(false);
    expect(text()).toContain("more than");
  });

  test("theme pull refuses a file listed over its size limit before downloading", async () => {
    for (const [path, size] of [
      ["assets/big.bin", THEME_FILE_LIMITS.assetBytes + 1],
      ["sections/big.liquid", THEME_FILE_LIMITS.textBytes + 1],
    ] as const) {
      const api = pullApi({ [path]: "a" }, [entryOf(path, "a", size)]);
      const root = tempTree({ "nomli.json": JSON.stringify(config) });
      const { io, text } = memoryIo(root, withToken);
      expect(await runCli(pull(api.url), io)).toBe(1);
      expect(blobRequests(api)).toEqual([]);
      expect(text()).toContain(path);
    }
  });

  test("theme pull accepts an asset above the text limit", async () => {
    const body = "a".repeat(THEME_FILE_LIMITS.textBytes + 1);
    const api = pullApi({ "assets/wide.css": body });
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    expect(await runCli(pull(api.url), memoryIo(root, withToken).io)).toBe(0);
  });

  test("theme pull stops reading a blob that outgrows its listed size", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const chunk = new TextEncoder().encode("abcd");
        for (let i = 0; i < 4; i++) controller.enqueue(chunk);
        controller.close();
      },
    });
    const api = pullApi(
      { "sections/hero.liquid": "abc" },
      undefined,
      {},
      () => new Response(stream),
    );
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(pull(api.url), io)).toBe(1);
    expect(existsSync(join(root, "theme"))).toBe(false);
    expect(text()).toContain("larger than its listed size");
  });

  test("theme pull downloads a shared blob once", async () => {
    const api = pullApi({ "assets/a.css": "same", "assets/b.css": "same" });
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    expect(await runCli(pull(api.url), memoryIo(root, withToken).io)).toBe(0);
    expect(blobRequests(api)).toHaveLength(1);
    expect(existsSync(join(root, "theme/assets/b.css"))).toBe(true);
  });

  test("theme pull refuses a listed hash that is not lowercase hex sha256", async () => {
    const api = fakeApi(() =>
      Response.json({
        deploymentId: ID,
        files: [{ path: "sections/hero.liquid", sha256: "../x", size: 1 }],
      }),
    );
    stops.push(api.stop);
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    expect(await runCli(pull(api.url), memoryIo(root, withToken).io)).toBe(3);
    expect(blobRequests(api)).toEqual([]);
  });
});

describe("theme pull writes", () => {
  test("theme pull re-checks the target after downloading", async () => {
    const root = tempTree({ "nomli.json": JSON.stringify(config), "outside/keep.txt": "k" });
    const plant = (fn: () => void) => {
      let done = false;
      return () => {
        if (!done) fn();
        done = true;
        return undefined;
      };
    };
    const arrived = plant(() => {
      mkdirSync(join(root, "theme/sections"), { recursive: true });
      writeFileSync(join(root, "theme/sections/hero.liquid"), "mine");
    });
    const api = pullApi({ "sections/hero.liquid": "new" }, undefined, {}, arrived);
    expect(await runCli(pull(api.url), memoryIo(root, withToken).io)).toBe(1);
    expect(readFileSync(join(root, "theme/sections/hero.liquid"), "utf8")).toBe("mine");

    const root2 = tempTree({ "nomli.json": JSON.stringify(config), "outside/keep.txt": "k" });
    const swapped = plant(() => {
      mkdirSync(join(root2, "theme"));
      symlinkSync(join(root2, "outside"), join(root2, "theme/sections"));
    });
    const api2 = pullApi({ "sections/hero.liquid": "new" }, undefined, {}, swapped);
    expect(await runCli(pull(api2.url, "--force"), memoryIo(root2, withToken).io)).toBe(1);
    expect(existsSync(join(root2, "outside/hero.liquid"))).toBe(false);
  });

  test("a write never follows a symlink at the file", async () => {
    const root = tempTree({ "elsewhere.txt": "e" });
    symlinkSync(join(root, "elsewhere.txt"), join(root, "link.liquid"));
    await expect(writeNoFollow(join(root, "link.liquid"), new Uint8Array([1]))).rejects.toThrow();
    expect(readFileSync(join(root, "elsewhere.txt"), "utf8")).toBe("e");
    await writeNoFollow(join(root, "fresh.liquid"), new Uint8Array([104, 105]));
    expect(readFileSync(join(root, "fresh.liquid"), "utf8")).toBe("hi");
  });

  test("theme pull lists existing files indented like other problem lines", async () => {
    const api = pullApi({ "sections/hero.liquid": "new" });
    const root = tempTree({
      "nomli.json": JSON.stringify(config),
      "theme/sections/hero.liquid": "mine",
    });
    const { io, lines } = memoryIo(root, withToken);
    expect(await runCli(pull(api.url), io)).toBe(1);
    expect(lines).toContain("  sections/hero.liquid");
  });
});

describe("theme pull set bounds", () => {
  const refused = async (listed: Listed[]) => {
    const api = pullApi({}, listed);
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(pull(api.url), io)).toBe(1);
    expect(blobRequests(api)).toEqual([]);
    expect(existsSync(join(root, "theme"))).toBe(false);
    return text();
  };
  const digest = (i: number) => sha(`blob-${i}`);

  test("theme pull refuses a path with a hidden segment before downloading", async () => {
    for (const paths of [["assets/.git/config", "assets/.git/HEAD"], ["assets/x/.env"]]) {
      const text = await refused(paths.map((p, i) => ({ path: p, sha256: digest(i), size: 1 })));
      expect(text).toContain(paths[0] as string);
    }
  });

  test("theme pull refuses one digest listed with two sizes", async () => {
    await refused([
      { path: "assets/a.css", sha256: digest(0), size: 1 },
      { path: "assets/b.css", sha256: digest(0), size: 2 },
    ]);
  });

  test("theme pull refuses a listing whose text exceeds the total text limit", async () => {
    const count = THEME_FILE_LIMITS.totalTextBytes / THEME_FILE_LIMITS.textBytes + 1;
    await refused(
      Array.from({ length: count }, (_, i) => ({
        path: `sections/s${i}.liquid`,
        sha256: digest(i),
        size: THEME_FILE_LIMITS.textBytes,
      })),
    );
  });

  test("theme pull refuses a listing over the deployment size cap", async () => {
    const count = Math.floor(SITE_LIMITS.maxTotalBytes / THEME_FILE_LIMITS.assetBytes) + 1;
    await refused(
      Array.from({ length: count }, (_, i) => ({
        path: `assets/a${i}.bin`,
        sha256: digest(i),
        size: THEME_FILE_LIMITS.assetBytes,
      })),
    );
  });

  test("theme pull counts a shared digest once toward the size cap", async () => {
    const count = Math.floor(SITE_LIMITS.maxTotalBytes / THEME_FILE_LIMITS.assetBytes) + 1;
    const body = "x".repeat(THEME_FILE_LIMITS.assetBytes);
    const listed = Array.from({ length: count }, (_, i) => ({
      path: `assets/a${i}.bin`,
      sha256: sha(body),
      size: Buffer.byteLength(body),
    }));
    const api = pullApi({ "assets/a0.bin": body }, listed);
    const root = tempTree({ "nomli.json": JSON.stringify(config) });
    expect(await runCli(pull(api.url), memoryIo(root, withToken).io)).toBe(0);
  });
});

describe("theme pull parent folders", () => {
  test("a write refuses a parent folder swapped for a symlink and creates nothing outside", async () => {
    const root = tempTree({ "outside/keep.txt": "k" });
    const dir = join(root, "theme");
    mkdirSync(dir);
    symlinkSync(join(root, "outside"), join(dir, "sections"));
    for (const path of ["sections/hero.liquid", "sections/deep/hero.liquid"]) {
      await expect(writeInto(dir, path, new Uint8Array([1]))).rejects.toThrow();
    }
    expect(readdirSync(join(root, "outside"))).toEqual(["keep.txt"]);
    await writeInto(dir, "assets/new/deep.css", new Uint8Array([1]));
    expect(existsSync(join(dir, "assets/new/deep.css"))).toBe(true);
  });

  test("a write creates a missing target folder", async () => {
    const root = tempTree({});
    await writeInto(join(root, "theme"), "a.liquid", new Uint8Array([1]));
    expect(existsSync(join(root, "theme/a.liquid"))).toBe(true);
  });

  test("a root that is a symlink is refused", async () => {
    const root = tempTree({ "outside/keep.txt": "k" });
    symlinkSync(join(root, "outside"), join(root, "theme"));
    await expect(writeInto(join(root, "theme"), "a.liquid", new Uint8Array([1]))).rejects.toThrow();
    expect(existsSync(join(root, "outside/a.liquid"))).toBe(false);
  });
});

describe("theme push hardening", () => {
  test("theme push skips dotfiles at every depth and counts them", async () => {
    const api = pushApi(() => []);
    const root = themeRepo({
      "sections/hero.liquid": "x",
      "assets/.env": "SECRET=1",
      ".DS_Store": "d",
      ".git/HEAD": "ref",
    });
    symlinkSync(join(root, "nomli.json"), join(root, "theme/.git/link"));
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(push(api.url), io)).toBe(0);
    const manifest = JSON.parse(new TextDecoder().decode(api.seen[0]?.body));
    expect(manifest.files.map((f: { path: string }) => f.path)).toEqual(["sections/hero.liquid"]);
    expect(text()).toContain("Skipped 3 hidden");
    expect(api.seen.some((s) => s.path.includes(sha("SECRET=1")))).toBe(false);
  });

  test("theme push of a clean folder prints no skipped line", async () => {
    const api = pushApi(() => []);
    const { io, text } = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
    expect(await runCli(push(api.url), io)).toBe(0);
    expect(text()).not.toContain("Skipped");
  });

  test("kit deploy still ships dotfiles", async () => {
    const api = fakeApi((req) => {
      const path = new URL(req.url).pathname;
      if (path === `${BASE}/deployments` && req.method === "POST") {
        return Response.json({ id: ID, missing: [] }, { status: 201 });
      }
      return Response.json({ id: ID, previewUrl: null });
    });
    stops.push(api.stop);
    const root = tempTree({
      "nomli.json": JSON.stringify(config),
      "build/client/powered.js": ATTRIBUTION_HTML,
      "build/client/index.html": "a",
      "build/client/.well-known/security.txt": "s",
    });
    const args = ["kit", "deploy", "--dir", "build/client", "--api", api.url];
    expect(await runCli(args, memoryIo(root, withToken).io)).toBe(0);
    const manifest = JSON.parse(new TextDecoder().decode(api.seen[0]?.body));
    expect(manifest.files.map((f: { path: string }) => f.path)).toContain(
      "/.well-known/security.txt",
    );
  });

  test("theme push names a missing folder, and passes other errors through", async () => {
    const api = pushApi(() => []);
    const missing = tempTree({ "nomli.json": JSON.stringify(config) });
    const first = memoryIo(missing, withToken);
    expect(await runCli(push(api.url), first.io)).toBe(1);
    expect(first.text()).toContain("is not a folder");

    const root = themeRepo({ "sections/hero.liquid": "x" });
    symlinkSync(join(root, "nomli.json"), join(root, "theme/sections/link.liquid"));
    const second = memoryIo(root, withToken);
    expect(await runCli(push(api.url), second.io)).toBe(1);
    expect(second.text()).toContain("symbolic links are not deployed");
    expect(second.text()).not.toContain("is not a folder");
  });
});

describe("server text is scrubbed", () => {
  const bidi = "x\u202Ey";

  test("a refusal code, missing and digest lines carry no control characters", async () => {
    const api = fakeApi(() =>
      problem(422, "bad\u202Ecode", { missing: ["m\u202En"], digests: ["d\u001b[2Je"] }),
    );
    stops.push(api.stop);
    const { io, text } = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
    expect(await runCli(push(api.url), io)).toBe(1);
    expect(text()).toContain("bad?code");
    expect(text()).toContain("m?n: missing");
    expect(text()).toContain("d?[2Je: size_mismatch");
    expect(text()).not.toContain("\u202E");
    expect(text()).not.toContain("\u001b");
  });

  test("an unexpected digest and the pushed id are scrubbed", async () => {
    const unexpected = pushApi(() => [bidi]);
    const first = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
    expect(await runCli(push(unexpected.url), first.io)).toBe(1);
    expect(first.text()).toContain("x?y");
    expect(first.text()).not.toContain("\u202E");

    const api = pushApi(() => [], { id: bidi, previewUrl: null });
    const second = memoryIo(themeRepo({ "sections/hero.liquid": "x" }), withToken);
    expect(await runCli(push(api.url), second.io)).toBe(0);
    expect(second.text()).toContain("Pushed x?y");
  });
});

describe("theme group help", () => {
  test("theme argument errors point at the theme help", async () => {
    const root = themeRepo({ "sections/hero.liquid": "x" });
    for (const args of [
      ["theme", "push", "a", "b"],
      ["theme", "push", "--bogus"],
      ["theme", "push", "--api"],
      ["theme", "1x"],
    ]) {
      const { io, text } = memoryIo(root, withToken);
      expect(await runCli(args, io)).toBe(1);
      expect(text()).toContain('"nomli theme help"');
      expect(text()).not.toContain("nomli kit help");
    }
  });

  test("kit usage mentions the theme group", async () => {
    const { io, text } = memoryIo(tempTree({}));
    await runCli(["kit", "help"], io);
    expect(text()).toContain("nomli theme");
  });
});
