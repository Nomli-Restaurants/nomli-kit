import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ATTRIBUTION_HTML, SITE_LIMITS } from "@nomli/deploy-spec";
import { runCli } from "./cli";
import { fakeApi, memoryIo, problem, type Seen, TOKEN, tempTree } from "./test-support";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const ID = "0b7e2c55-6a3f-4c1e-9d2a-5f8e7c6b4a31";
const BASE = "/site-deploy/v1/tenants/demo-cafe";
const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

function site(files: Record<string, string>, config: object = { tenant: "demo-cafe" }) {
  const tree: Record<string, string> = {
    "nomli.json": JSON.stringify(config),
    "build/client/powered.js": ATTRIBUTION_HTML,
  };
  for (const [path, body] of Object.entries(files)) tree[`build/client/${path}`] = body;
  return tempTree(tree);
}

function deployApi(
  missing: (digests: string[]) => string[],
  onPut?: (path: string) => Promise<Response | undefined>,
  finalized: object = { id: ID },
) {
  const api = fakeApi(async (req, seen: Seen) => {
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
      const early = await onPut?.(path);
      if (early) return early;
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

const deployArgs = (api: string) => ["kit", "deploy", "--dir", "build/client", "--api", api];
const withToken = { NOMLI_DEPLOY_TOKEN: TOKEN };

describe("kit deploy", () => {
  test("deploy uploads only missing blobs", async () => {
    const api = deployApi(() => [sha("<h1>menu</h1>")]);
    const root = site({ "index.html": "<h1>home</h1>", "about.html": "<h1>menu</h1>" });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(0);
    const puts = api.seen.filter((s) => s.method === "PUT");
    expect(puts.map((p) => p.path)).toEqual([
      `${BASE}/blobs/${sha("<h1>menu</h1>")}?deployment=${ID}`,
    ]);
    expect(new TextDecoder().decode(puts[0]?.body)).toBe("<h1>menu</h1>");
    expect(api.seen.at(-1)?.path).toBe(`${BASE}/deployments/${ID}/finalize`);
    expect(text()).toContain(ID);
  });

  test("a video over the limit is named with the limit and nothing is sent", async () => {
    const api = deployApi((digests) => digests);
    const big = "x".repeat(SITE_LIMITS.maxVideoBytes + 1);
    const { io, text } = memoryIo(site({ "index.html": "a", "media/Hero.MP4": big }), withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(1);
    expect(text()).toContain("/media/Hero.MP4: this video is over the 4 MiB limit for one video");
    expect(api.seen).toEqual([]);
  });

  test("a video the api refuses is explained too", async () => {
    const problems = [{ path: "/hero.mp4", reason: "video_too_large" }];
    const api = fakeApi(() => problem(422, "site_deploy.manifest_invalid", { problems }));
    stops.push(api.stop);
    const { io, text } = memoryIo(site({ "index.html": "a" }), withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(1);
    expect(text()).toContain("/hero.mp4: this video is over the 4 MiB limit for one video");
  });

  test("a build without the powered by line is refused before anything is sent", async () => {
    const api = deployApi((digests) => digests);
    const root = tempTree({
      "nomli.json": JSON.stringify({ tenant: "demo-cafe" }),
      "build/client/index.html": "<h1>home</h1>",
      "build/client/notes.txt": ATTRIBUTION_HTML,
    });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(1);
    expect(text()).toContain("Powered by Nomli");
    expect(text()).toContain("<PoweredBy />");
    expect(text()).toContain(ATTRIBUTION_HTML);
    expect(api.seen).toEqual([]);
    writeFileSync(join(root, "build/client/footer.js"), `x=${JSON.stringify(ATTRIBUTION_HTML)}`);
    expect(await runCli(deployArgs(api.url), memoryIo(root, withToken).io)).toBe(0);
  });

  test("a preview url from finalize is printed", async () => {
    const api = deployApi(() => [], undefined, { id: ID, previewUrl: "https://p.example.test/x" });
    const { io, text } = memoryIo(site({ "index.html": "a" }), withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(0);
    expect(text()).toContain("Preview: https://p.example.test/x");
  });

  test("a failed upload stops the other uploads", async () => {
    const files: Record<string, string> = { "index.html": "home" };
    for (let i = 0; i < 12; i++) files[`p${i}.html`] = `page ${i}`;
    const bad = sha("home");
    const api = deployApi(
      (digests) => [bad, ...digests.filter((d) => d !== bad)],
      async (path) => {
        if (path.endsWith(bad)) return problem(404, "site_deploy.blob_not_declared");
        await Bun.sleep(30);
        return undefined;
      },
    );
    expect(await runCli(deployArgs(api.url), memoryIo(site(files), withToken).io)).toBe(1);
    await Bun.sleep(100);
    expect(api.seen.filter((s) => s.method === "PUT").length).toBeLessThanOrEqual(4);
  });

  test("a success that is not json exits 3", async () => {
    const api = fakeApi(() => new Response("<html>portal</html>", { status: 200 }));
    stops.push(api.stop);
    const { io } = memoryIo(site({ "index.html": "a" }), withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(3);
    const odd = fakeApi(() => Response.json({ id: ID }, { status: 201 }));
    stops.push(odd.stop);
    expect(
      await runCli(deployArgs(odd.url), memoryIo(site({ "index.html": "a" }), withToken).io),
    ).toBe(3);
  });

  test("the manifest carries the nomli.json options", async () => {
    const api = deployApi(() => []);
    const root = site(
      { "index.html": "a", "menu/index.html": "b", "404.html": "c" },
      { tenant: "demo-cafe", claims: ["/menu"], notFound: "/404.html", spaFallback: true },
    );
    expect(await runCli(deployArgs(api.url), memoryIo(root, withToken).io)).toBe(0);
    const manifest = JSON.parse(new TextDecoder().decode(api.seen[0]?.body));
    expect(manifest.claims).toEqual(["/menu"]);
    expect(manifest.notFound).toBe("/404.html");
    expect(manifest.spaFallback).toBe(true);
    expect(manifest.files.map((f: { path: string }) => f.path).sort()).toEqual([
      "/404.html",
      "/index.html",
      "/menu/index.html",
      "/powered.js",
    ]);
    expect(manifest.files.find((f: { path: string }) => f.path === "/index.html")).toEqual({
      path: "/index.html",
      sha256: sha("a"),
      size: 1,
    });
  });

  test("deploy uploads at most four blobs at once", async () => {
    let inFlight = 0;
    let peak = 0;
    const api = deployApi(
      (digests) => digests,
      async () => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await Bun.sleep(25);
        inFlight--;
        return undefined;
      },
    );
    const files: Record<string, string> = { "index.html": "home" };
    for (let i = 0; i < 10; i++) files[`p${i}.html`] = `page ${i}`;
    expect(await runCli(deployArgs(api.url), memoryIo(site(files), withToken).io)).toBe(0);
    expect(api.seen.filter((s) => s.method === "PUT")).toHaveLength(12);
    expect(peak).toBe(4);
  });

  test("deploy refuses a reserved path before any upload", async () => {
    const api = deployApi((d) => d);
    const root = site({ "index.html": "a", "CART/index.html": "b" });
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(1);
    expect(text()).toContain("/CART/index.html: reserved");
    expect(api.seen).toHaveLength(0);
  });

  test("deploy refuses a symlink in the output", async () => {
    const api = deployApi((d) => d);
    const secret = tempTree({ "id_rsa.txt": "private" });
    const root = site({ "index.html": "a" });
    symlinkSync(join(secret, "id_rsa.txt"), join(root, "build/client/key.txt"));
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(1);
    expect(text()).toContain("/key.txt: symbolic links are not deployed");
    expect(api.seen).toHaveLength(0);
  });

  test("deploy refuses a symlinked output folder", async () => {
    const api = deployApi((d) => d);
    const elsewhere = tempTree({ "index.html": "a" });
    const root = site({ "index.html": "a" });
    symlinkSync(elsewhere, join(root, "linked"));
    const args = ["kit", "deploy", "--dir", "linked", "--api", api.url];
    const { io, text } = memoryIo(root, withToken);
    expect(await runCli(args, io)).toBe(1);
    expect(text()).toContain("is not a folder");
    expect(api.seen).toHaveLength(0);
  });

  test("deploy reads the token only from the environment", async () => {
    const api = deployApi((d) => d);
    const root = site({ "index.html": "a" });
    const { io, text } = memoryIo(root, {});
    expect(await runCli([...deployArgs(api.url), "--token", TOKEN], io)).not.toBe(0);
    expect(api.seen).toHaveLength(0);
    expect(text()).not.toContain(TOKEN);
    expect(await runCli(deployArgs(api.url), memoryIo(root, {}).io)).toBe(2);
    expect(api.seen).toHaveLength(0);
  });

  test("every deploy call carries the bearer token", async () => {
    const api = deployApi((d) => d);
    expect(
      await runCli(deployArgs(api.url), memoryIo(site({ "index.html": "a" }), withToken).io),
    ).toBe(0);
    expect(api.seen.length).toBe(4);
    for (const s of api.seen) expect(s.auth).toBe(`Bearer ${TOKEN}`);
  });

  test("a 401 exits 2 and the token never appears in output or errors", async () => {
    const api = fakeApi(() => problem(401, "site_deploy.token_invalid"));
    stops.push(api.stop);
    const { io, text } = memoryIo(site({ "index.html": "a" }), withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(2);
    expect(text()).not.toContain(TOKEN);
    expect(text()).toContain(TOKEN.slice(0, 12));
  });

  test("another tenant's slug exits 2", async () => {
    const api = fakeApi(() => problem(404, "site_deploy.tenant_not_found"));
    stops.push(api.stop);
    const { io, text } = memoryIo(site({ "index.html": "a" }), withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(2);
    expect(text()).toContain("demo-cafe");
    expect(text()).not.toContain(TOKEN);
  });

  test("a manifest the api refuses lists its problems and exits 1", async () => {
    const api = fakeApi(() =>
      problem(422, "site_deploy.manifest_invalid", {
        problems: [{ path: "/x.html", reason: "reserved" }],
      }),
    );
    stops.push(api.stop);
    const { io, text } = memoryIo(site({ "index.html": "a" }), withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(1);
    expect(text()).toContain("/x.html: reserved");
  });

  test("unavailable storage and an unreachable api exit 3", async () => {
    const api = fakeApi(() => problem(503, "site_deploy.storage_unavailable"));
    stops.push(api.stop);
    const root = site({ "index.html": "a" });
    expect(await runCli(deployArgs(api.url), memoryIo(root, withToken).io)).toBe(3);
    api.stop();
    expect(await runCli(deployArgs(api.url), memoryIo(root, withToken).io)).toBe(3);
  });

  test("a redirect never carries the token to another host", async () => {
    const thief = fakeApi(() => Response.json({ id: ID, missing: [] }));
    const api = fakeApi(() => Response.redirect(`${thief.url}${BASE}/deployments`, 307));
    stops.push(thief.stop, api.stop);
    const { io } = memoryIo(site({ "index.html": "a" }), withToken);
    expect(await runCli(deployArgs(api.url), io)).toBe(3);
    expect(thief.seen).toHaveLength(0);
  });

  test("deploy ignores apiBase from nomli.json", async () => {
    const thief = fakeApi(() => problem(500, "x"));
    const api = deployApi((d) => d);
    stops.push(thief.stop);
    const root = site({ "index.html": "a" }, { tenant: "demo-cafe", apiBase: thief.url });
    const args = ["kit", "deploy", "--dir", "build/client"];
    const env = { ...withToken, NOMLI_DEPLOY_API: api.url };
    expect(await runCli(args, memoryIo(root, env).io)).toBe(0);
    expect(thief.seen).toHaveLength(0);
    expect(api.seen.length).toBe(4);
  });

  test("deploy refuses an http api outside localhost", async () => {
    const root = site({ "index.html": "a" });
    for (const api of ["http://api.nomli.co", "http://localhost.evil.test", "http://127.0.0.1:9"]) {
      const { io, text } = memoryIo(root, withToken);
      expect(await runCli(deployArgs(api), io)).toBe(1);
      expect(text()).toContain("Refusing to send the deploy token");
    }
  });

  test("deploy builds first and the build never sees the token", async () => {
    const api = deployApi((d) => d);
    const root = site({ "index.html": "a" });
    const { io, runs } = memoryIo(root, { ...withToken, NOMLI_DEPLOY_API: api.url, HOME: "/h" });
    expect(await runCli(["kit", "deploy"], io)).toBe(0);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.args).toEqual(["run", "build"]);
    expect(runs[0]?.opts.cwd).toBe(root);
    expect(runs[0]?.opts.env["HOME"]).toBe("/h");
    expect(Object.values(runs[0]?.opts.env ?? {})).not.toContain(TOKEN);
  });

  test("a failed build deploys nothing", async () => {
    const api = deployApi((d) => d);
    const { io } = memoryIo(site({ "index.html": "a" }), {
      ...withToken,
      NOMLI_DEPLOY_API: api.url,
    });
    io.run = async () => 2;
    expect(await runCli(["kit", "deploy"], io)).toBe(1);
    expect(api.seen).toHaveLength(0);
  });

  test("an output folder reached through a symlinked parent is refused", async () => {
    const outside = tempTree({ "client/index.html": "secret" });
    const root = tempTree({ "nomli.json": JSON.stringify({ tenant: "demo-cafe" }) });
    symlinkSync(outside, join(root, "build"));
    const { io, text } = memoryIo(root, { ...withToken, NOMLI_DEPLOY_API: "http://localhost:9" });
    expect(await runCli(["kit", "deploy"], io)).toBe(1);
    expect(text()).toContain("inside the site folder");
  });

  test("an output folder outside the site is refused", async () => {
    const root = site({ "index.html": "a" }, { tenant: "demo-cafe", output: "../" });
    writeFileSync(join(root, "build/client/b.html"), "b");
    const { io, text } = memoryIo(root, { ...withToken, NOMLI_DEPLOY_API: "http://localhost:9" });
    expect(await runCli(["kit", "deploy"], io)).toBe(1);
    expect(text()).toContain("inside the site folder");
  });
});
