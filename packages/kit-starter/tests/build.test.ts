import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { checkSiteUpload, hasAttribution, SiteManifestSchema } from "@nomli/deploy-spec";

const root = join(import.meta.dir, "..");
const out = join(root, "build/client");
const SENTINEL = 987654;
const KEY = "nomli_pk_abcdefghijklmnopqrstuvwxyz012345";
const TOKEN = "nomli_dt_sentinelsentinelsentinelsentinel";
const NOT_FOUND = "404/index.html";
const PAGES = [
  "index.html",
  "about/index.html",
  "locations/index.html",
  "our-menu/index.html",
  NOT_FOUND,
];

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

const menu = {
  branchId: "11111111-1111-4111-8111-111111111111",
  categories: [
    {
      id: "c1",
      name: "Mains",
      slug: "mains",
      items: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          slug: "burger",
          name: "Burger",
          description: null,
          price: { amountMinor: SENTINEL, currency: "PKR", formatted: "PKR 9,876.54" },
          compareAt: null,
          badges: [],
          image: null,
          hasModifiers: false,
        },
      ],
    },
  ],
};

const refused: { code: number; text: string }[] = [];

async function build(env: Record<string, string | undefined>) {
  const child = Bun.spawn(["bun", "run", "react-router", "build"], {
    cwd: root,
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [code, out, err] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { code, text: out + err };
}

let api: ReturnType<typeof Bun.serve>;
let hits = 0;

beforeAll(async () => {
  api = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: () => {
      hits += 1;
      return Response.json(menu);
    },
  });
  for (const key of [undefined, TOKEN]) {
    refused.push(await build({ VITE_NOMLI_KEY: undefined, NOMLI_PUBLISHABLE_KEY: key }));
  }
  const { code, text } = await build({
    NOMLI_DEPLOY_TOKEN: TOKEN,
    VITE_NOMLI_KEY: KEY,
    VITE_NOMLI_API: `http://127.0.0.1:${api.port}`,
  });
  if (code !== 0) throw new Error(text);
}, 240_000);

afterAll(() => api?.stop(true));

function manifest() {
  const files = walk(out).map((full) => {
    const bytes = readFileSync(full);
    return {
      path: `/${relative(out, full).split("\\").join("/")}`,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      size: bytes.byteLength,
    };
  });
  return SiteManifestSchema.parse({ files });
}

test("a build without a publishable key names the setting", () => {
  expect(refused.length).toBe(2);
  for (const { code, text } of refused) {
    expect(code).not.toBe(0);
    expect(text).toContain("Set NOMLI_PUBLISHABLE_KEY");
    expect(text).not.toContain("Unexpected Server Error");
    expect(text).not.toContain(TOKEN);
  }
});

test("the starter build passes checkSiteUpload", () => {
  expect(checkSiteUpload(manifest())).toEqual([]);
});

test("every page shows the powered by line once, in the footer, and the js carries it", () => {
  for (const page of PAGES) {
    const html = readFileSync(join(out, page), "utf8");
    expect(html.match(/<a [^>]*data-nomli-part="powered-by"/g)?.length).toBe(1);
    expect(html).toMatch(/<footer>.*data-nomli-part="powered-by".*<\/footer>/s);
    expect(hasAttribution(html)).toBe(true);
  }
  const js = walk(out).filter((f) => f.endsWith(".js"));
  expect(js.some((f) => hasAttribution(readFileSync(f, "utf8")))).toBe(true);
});

test("the page for unknown addresses is the splat route, in the build and in nomli.json", async () => {
  const config = await Bun.file(join(root, "nomli.json")).json();
  expect(config.notFound).toBe(`/${NOT_FOUND}`);
  const routes = readFileSync(join(root, "app/routes.ts"), "utf8");
  expect(routes).toContain('route("*", "routes/not-found.tsx")');
  expect(routes).not.toMatch(/route\("\/?404/);
  const html = readFileSync(join(out, NOT_FOUND), "utf8");
  expect(html).toContain("<h1>Page not found</h1>");
  expect(html.match(/<header>/g)?.length).toBe(1);
});

test("the starter ships no reserved path", () => {
  const paths = manifest().files.map((f) => f.path);
  for (const page of PAGES) expect(paths).toContain(`/${page}`);
  expect(paths.filter((p) => /^\/(menu|cart|__nomli|api)(\/|\.|$)/.test(p))).toEqual([]);
});

test("prerendered HTML carries no price", () => {
  const htmlFiles = walk(out).filter((f) => f.endsWith(".html"));
  expect(htmlFiles.length).toBeGreaterThanOrEqual(PAGES.length);
  for (const file of htmlFiles) {
    const html = readFileSync(file, "utf8");
    expect(html).not.toContain(String(SENTINEL));
    expect(html).not.toContain("9,876.54");
  }
  expect(hits).toBe(0);
});

test("the starter leaves the title and the search tags to Nomli", () => {
  for (const page of PAGES) {
    const html = readFileSync(join(out, page), "utf8");
    expect(html).toContain("<head>");
    expect(html).not.toMatch(/<title|name="description"|rel="canonical"|ld\+json/);
  }
});

test("every prerendered page has the checkout button and no local menu or cart link", () => {
  for (const page of PAGES) {
    const html = readFileSync(join(out, page), "utf8");
    expect(html).toContain('data-nomli-part="checkout"');
    expect(html).not.toMatch(/href="\/(menu|cart)(\/|")/);
  }
});

test("the starter neither references nor inlines the deploy token", () => {
  const sources = walk(root).filter(
    (f) => !/node_modules|\/build\/|\.react-router|\/tests\//.test(f),
  );
  expect(sources.length).toBeGreaterThan(5);
  for (const file of sources) {
    const text = readFileSync(file, "utf8");
    expect(text).not.toContain("DEPLOY_TOKEN");
    expect(text).not.toContain(TOKEN);
  }
  for (const file of walk(out)) expect(readFileSync(file, "utf8")).not.toContain(TOKEN);
});
