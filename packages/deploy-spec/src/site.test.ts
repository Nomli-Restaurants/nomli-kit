import { describe, expect, test } from "bun:test";
import {
  checkSiteManifest,
  checkSiteUpload,
  normalizeSitePath,
  SITE_CLAIMABLE_PATHS,
  SITE_DENIED_PATHS,
  SITE_LIMITS,
  type SiteManifest,
  SiteManifestSchema,
  type SitePathProblem,
  SITE_CONTENT_TYPES,
  isVideoPath,
  servedPathOf,
  siteContentTypeOf,
  THEME_UPLOAD_MAX_FILES,
  ThemeManifestUploadSchema,
} from "./index.ts";

const DIGEST_A = "a".repeat(64);
const DIGEST_B = "b".repeat(64);

function file(path: string, sha256 = DIGEST_A, size = 10) {
  return { path, sha256, size };
}

function manifest(over: Partial<SiteManifest> = {}): SiteManifest {
  return SiteManifestSchema.parse({ files: [file("/index.html")], ...over });
}

function problemsFor(m: SiteManifest, path: string): SitePathProblem["reason"][] {
  return checkSiteManifest(m)
    .filter((p) => p.path === path)
    .map((p) => p.reason);
}

describe("normalizeSitePath", () => {
  test("accepts a plain absolute file path unchanged", () => {
    expect(normalizeSitePath("/a/b.html")).toBe("/a/b.html");
    expect(normalizeSitePath("/assets/app-3f2a.js")).toBe("/assets/app-3f2a.js");
  });

  test("normalizeSitePath refuses dot segments, encoded dots and backslashes", () => {
    for (const raw of [
      "/../x",
      "/a/../x",
      "/./x",
      "/a/.",
      "/%2e%2e/x",
      "/%2E%2E/x",
      "/a%2fb.html",
      "/a\\b.html",
      "\\x.html",
      "/a//b.html",
      "a/b.html",
      "/",
      "",
      "/a/",
    ]) {
      expect(normalizeSitePath(raw)).toBeNull();
    }
  });

  test("normalizeSitePath refuses non-ASCII and control characters", () => {
    for (const raw of ["/café.html", "/a\u0000.html", "/a\n.html", "/a\u007f.html", "/a b.html"]) {
      expect(normalizeSitePath(raw)).toBeNull();
    }
  });

  test("refuses characters a browser would percent-encode", () => {
    for (const ch of ['"', "<", ">", "`", "{", "}", "|", "^", "[", "]"]) {
      expect(normalizeSitePath(`/a${ch}b.html`)).toBeNull();
    }
    expect(normalizeSitePath("/a-b_c.~!$&'()*+,;=:@.html")).toBe("/a-b_c.~!$&'()*+,;=:@.html");
  });

  test("refuses query and fragment characters", () => {
    expect(normalizeSitePath("/a?.html")).toBeNull();
    expect(normalizeSitePath("/a#.html")).toBeNull();
  });

  test("refuses a path over the length cap", () => {
    const ok = `/${"a".repeat(SITE_LIMITS.maxPathLength - 6)}.html`;
    expect(ok.length).toBe(SITE_LIMITS.maxPathLength);
    expect(normalizeSitePath(ok)).toBe(ok);
    expect(normalizeSitePath(`/${ok}`)).toBeNull();
  });
});

describe("servedPathOf", () => {
  test("strips index.html and the html extension", () => {
    expect(servedPathOf("/about/index.html")).toBe("/about");
    expect(servedPathOf("/index.html")).toBe("/");
    expect(servedPathOf("/cart.html")).toBe("/cart");
    expect(servedPathOf("/assets/app.js")).toBe("/assets/app.js");
  });
});

describe("content types", () => {
  test("known extensions resolve case-insensitively", () => {
    expect(siteContentTypeOf("/a/B.PNG")).toBe("image/png");
    expect(siteContentTypeOf("/index.html")).toContain("text/html");
  });

  test("prototype keys are not extensions", () => {
    expect(siteContentTypeOf("/x.constructor")).toBeNull();
    expect(siteContentTypeOf("/x.__proto__")).toBeNull();
    expect(siteContentTypeOf("/noext")).toBeNull();
  });
});

describe("checkSiteManifest", () => {
  test("a minimal manifest is deployable", () => {
    expect(checkSiteManifest(manifest())).toEqual([]);
  });

  test("a file under /cart is reserved", () => {
    const m = manifest({ files: [file("/index.html"), file("/cart/index.html")] });
    expect(problemsFor(m, "/cart/index.html")).toEqual(["reserved"]);
    const flat = manifest({ files: [file("/index.html"), file("/cart.html")] });
    expect(problemsFor(flat, "/cart.html")).toEqual(["reserved"]);
  });

  test("/CART/index.html is reserved", () => {
    const m = manifest({
      files: [file("/index.html"), file("/CART/index.html"), file("/Checkout.html")],
    });
    expect(problemsFor(m, "/CART/index.html")).toEqual(["reserved"]);
    expect(problemsFor(m, "/Checkout.html")).toEqual(["reserved"]);
  });

  test("/menu ships only when claimed", () => {
    const files = [file("/index.html"), file("/menu/index.html"), file("/Terms.html")];
    expect(problemsFor(manifest({ files }), "/menu/index.html")).toEqual(["reserved"]);
    expect(problemsFor(manifest({ files }), "/Terms.html")).toEqual(["reserved"]);
    expect(checkSiteManifest(manifest({ files, claims: ["/menu", "/terms"] }))).toEqual([]);
    const onlyMenu = manifest({ files, claims: ["/menu"] });
    expect(problemsFor(onlyMenu, "/menu/index.html")).toEqual([]);
    expect(problemsFor(onlyMenu, "/Terms.html")).toEqual(["reserved"]);
  });

  test("/preview can never be claimed", () => {
    expect(SITE_CLAIMABLE_PATHS).not.toContain("/preview");
    const parsed = SiteManifestSchema.safeParse({
      files: [file("/index.html")],
      claims: ["/preview"],
    });
    expect(parsed.success).toBe(false);
    const forced = { ...manifest({ files: [file("/index.html"), file("/preview/index.html")] }) };
    (forced as { claims: string[] }).claims = ["/preview"];
    expect(problemsFor(forced, "/preview/index.html")).toEqual(["reserved"]);
  });

  test("/__nomli, /api and /.well-known/acme-challenge are denied", () => {
    expect(SITE_DENIED_PATHS).toContain("/.well-known/acme-challenge");
    const paths = [
      "/__nomli/x.js",
      "/api/diner/x.json",
      "/.well-known/acme-challenge/x.txt",
      "/WS/x.js",
      "/Api.html",
    ];
    const m = manifest({ files: [file("/index.html"), ...paths.map((p) => file(p))] });
    for (const p of paths) expect(problemsFor(m, p)).toEqual(["denied"]);
  });

  test("a mixed-case .HTML extension is reserved like .html", () => {
    const paths = ["/cart.HTML", "/Checkout.Html", "/menu.HTML", "/api.HTML"];
    const m = manifest({ files: [file("/index.html"), ...paths.map((p) => file(p))] });
    expect(problemsFor(m, "/cart.HTML")).toEqual(["reserved"]);
    expect(problemsFor(m, "/Checkout.Html")).toEqual(["reserved"]);
    expect(problemsFor(m, "/menu.HTML")).toEqual(["reserved"]);
    expect(problemsFor(m, "/api.HTML")).toEqual(["denied"]);
  });

  test("/cartoon.html is allowed", () => {
    const m = manifest({
      files: [
        file("/index.html"),
        file("/cartoon.html"),
        file("/terms-of-sale/index.html"),
        file("/.well-known/security.txt"),
      ],
    });
    expect(checkSiteManifest(m)).toEqual([]);
  });

  test("an invalid path is reported as invalid", () => {
    const m = manifest({ files: [file("/index.html"), file("/../etc/passwd.txt")] });
    expect(problemsFor(m, "/../etc/passwd.txt")).toEqual(["invalid"]);
  });

  test("a bare .html file name is refused", () => {
    const m = manifest({ files: [file("/index.html"), file("/.html"), file("/a/.HTML")] });
    expect(problemsFor(m, "/.html")).toEqual(["invalid"]);
    expect(problemsFor(m, "/a/.HTML")).toEqual(["invalid"]);
  });

  test("a repeated path is refused", () => {
    const m = manifest({ files: [file("/index.html"), file("/a.js"), file("/a.js")] });
    expect(problemsFor(m, "/a.js")).toEqual(["invalid"]);
  });

  test("a manifest without /index.html is refused", () => {
    const m = manifest({ files: [file("/about/index.html")] });
    expect(checkSiteManifest(m)).toEqual([{ path: "/index.html", reason: "missing_index" }]);
  });

  test("one digest with two sizes is refused", () => {
    const m = manifest({
      files: [file("/index.html", DIGEST_A, 10), file("/b.html", DIGEST_A, 11)],
    });
    expect(problemsFor(m, "/b.html")).toEqual(["invalid"]);
    const same = manifest({
      files: [file("/index.html", DIGEST_A, 10), file("/b.html", DIGEST_A, 10)],
    });
    expect(checkSiteManifest(same)).toEqual([]);
  });

  test("an unknown extension is refused", () => {
    const m = manifest({ files: [file("/index.html"), file("/run.exe"), file("/README")] });
    expect(problemsFor(m, "/run.exe")).toEqual(["type"]);
    expect(problemsFor(m, "/README")).toEqual(["type"]);
  });

  test("2001 files are refused", () => {
    const files = [
      file("/index.html"),
      ...Array.from({ length: 2000 }, (_, i) => file(`/f${i}.js`)),
    ];
    expect(files.length).toBe(2001);
    expect(SiteManifestSchema.safeParse({ files }).success).toBe(false);
    const forced = { ...manifest(), files };
    expect(checkSiteManifest(forced)).toContainEqual({ path: "*", reason: "too_many" });
  });

  test("a file over the per-file cap is too large", () => {
    const m = manifest({
      files: [file("/index.html"), file("/big.mp4", DIGEST_B, SITE_LIMITS.maxFileBytes + 1)],
    });
    expect(problemsFor(m, "/big.mp4")).toEqual(["too_large"]);
    const atCap = manifest({
      files: [file("/index.html"), file("/big.mp4", DIGEST_B, SITE_LIMITS.maxFileBytes)],
    });
    expect(checkSiteManifest(atCap)).toEqual([]);
  });

  test("an upload with a video over the video cap is refused, whatever the letter case", () => {
    for (const path of ["/hero.mp4", "/hero.MP4", "/clips/hero.WebM"]) {
      const at = (size: number) =>
        checkSiteUpload(manifest({ files: [file("/index.html"), file(path, DIGEST_B, size)] }));
      expect(at(SITE_LIMITS.maxVideoBytes)).toEqual([]);
      expect(at(SITE_LIMITS.maxVideoBytes + 1)).toEqual([{ path, reason: "video_too_large" }]);
      expect(at(SITE_LIMITS.maxFileBytes + 1)).toEqual([{ path, reason: "video_too_large" }]);
    }
  });

  test("the video cap is 4 MiB and leaves other files and other problems alone", () => {
    expect<number>(SITE_LIMITS.maxVideoBytes).toBe(4 * 1024 * 1024);
    const big = SITE_LIMITS.maxVideoBytes + 1;
    const files = [file("/model.glb", DIGEST_B, big), file("/cart/a.mp4", "c".repeat(64), 1)];
    expect(checkSiteUpload(manifest({ files }))).toEqual([
      { path: "/cart/a.mp4", reason: "reserved" },
      { path: "/index.html", reason: "missing_index" },
    ]);
  });

  test("every video type a site serves counts as a video", () => {
    const videos = Object.keys(SITE_CONTENT_TYPES).filter((ext) => isVideoPath(`/a.${ext}`));
    expect(videos).toEqual(["mp4", "webm"]);
  });

  test("a stored manifest with a video over the upload cap still passes", () => {
    const files = [file("/index.html"), file("/big.mp4", DIGEST_B, SITE_LIMITS.maxFileBytes)];
    expect(checkSiteManifest(manifest({ files }))).toEqual([]);
  });

  test("a deployment over the total cap is too large", () => {
    const files = [file("/index.html")];
    for (let i = 0; i < 11; i++)
      files.push(file(`/v${i}.mp4`, i.toString(16).padStart(64, "c"), SITE_LIMITS.maxFileBytes));
    expect(checkSiteManifest(manifest({ files }))).toContainEqual({
      path: "*",
      reason: "too_large",
    });
  });

  test("a notFound path outside the files is refused", () => {
    const m = manifest({ notFound: "/404.html" });
    expect(problemsFor(m, "/404.html")).toEqual(["invalid"]);
    const ok = manifest({ files: [file("/index.html"), file("/404.html")], notFound: "/404.html" });
    expect(checkSiteManifest(ok)).toEqual([]);
  });

  test("notFound must be an html file", () => {
    const m = manifest({ files: [file("/index.html"), file("/404.json")], notFound: "/404.json" });
    expect(problemsFor(m, "/404.json")).toEqual(["invalid"]);
  });

  test("a brand logo must be a raster image", () => {
    const files = [file("/index.html"), file("/logo.svg"), file("/logo.PNG")];
    expect(problemsFor(manifest({ files, brand: { logo: "/logo.svg" } }), "/logo.svg")).toEqual([
      "invalid",
    ]);
    expect(problemsFor(manifest({ files, brand: { logo: "/index.html" } }), "/index.html")).toEqual(
      ["invalid"],
    );
    expect(checkSiteManifest(manifest({ files, brand: { logo: "/logo.PNG" } }))).toEqual([]);
  });

  test("a brand logo outside the files is refused", () => {
    const brand = { logo: "/logo.webp" };
    expect(problemsFor(manifest({ brand }), "/logo.webp")).toEqual(["invalid"]);
    const ok = manifest({ files: [file("/index.html"), file("/logo.webp")], brand });
    expect(checkSiteManifest(ok)).toEqual([]);
  });

  test("the root is never an immutable prefix", () => {
    expect(problemsFor(manifest({ immutablePrefixes: ["/"] }), "/")).toEqual(["invalid"]);
  });

  test("an immutable prefix never covers a reserved or denied path", () => {
    for (const prefix of ["/cart/", "/CART/", "/menu/", "/preview/"]) {
      expect(problemsFor(manifest({ immutablePrefixes: [prefix] }), prefix)).toEqual(["reserved"]);
    }
    for (const prefix of [
      "/api/",
      "/.well-known/acme-challenge/",
      "/.well-known/",
      "/.Well-Known/",
    ]) {
      expect(problemsFor(manifest({ immutablePrefixes: [prefix] }), prefix)).toEqual(["denied"]);
    }
    const claimed = manifest({
      files: [file("/index.html"), file("/menu/index.html")],
      claims: ["/menu"],
      immutablePrefixes: ["/menu/"],
    });
    expect(problemsFor(claimed, "/menu/")).toEqual(["reserved"]);
    expect(checkSiteManifest(manifest({ immutablePrefixes: ["/cartoon/"] }))).toEqual([]);
  });

  test("an immutable prefix must be a directory path", () => {
    expect(problemsFor(manifest({ immutablePrefixes: ["assets/"] }), "assets/")).toEqual([
      "invalid",
    ]);
    expect(problemsFor(manifest({ immutablePrefixes: ["/../"] }), "/../")).toEqual(["invalid"]);
    expect(checkSiteManifest(manifest({ immutablePrefixes: ["/assets/", "/_app/"] }))).toEqual([]);
  });
});

describe("ThemeManifestUploadSchema", () => {
  const installId = "11111111-1111-4111-8111-111111111111";
  const files = (n: number) => Array.from({ length: n }, (_, i) => file(`snippets/s${i}.liquid`));

  test("a kit manifest without kind parses as kit and refuses kind theme", () => {
    expect(manifest().kind).toBe("kit");
    const theme = { kind: "theme", files: [file("/index.html")] };
    expect(SiteManifestSchema.safeParse(theme).success).toBe(false);
  });

  test("a theme manifest names its install, is strict and is capped", () => {
    const ok = { kind: "theme", installId, files: files(THEME_UPLOAD_MAX_FILES) };
    expect(ThemeManifestUploadSchema.safeParse(ok).success).toBe(true);
    const over = { ...ok, files: files(THEME_UPLOAD_MAX_FILES + 1) };
    expect(ThemeManifestUploadSchema.safeParse(over).success).toBe(false);
    expect(ThemeManifestUploadSchema.safeParse({ ...ok, claims: [] }).success).toBe(false);
    expect(ThemeManifestUploadSchema.safeParse({ ...ok, installId: "x" }).success).toBe(false);
    expect(ThemeManifestUploadSchema.safeParse({ ...ok, kind: "kit" }).success).toBe(false);
  });
});

describe("SiteManifestSchema", () => {
  test("defaults claims, notFound, spaFallback and immutable prefixes", () => {
    const m = manifest();
    expect(m.claims).toEqual([]);
    expect(m.notFound).toBeNull();
    expect(m.spaFallback).toBe(false);
    expect(m.immutablePrefixes).toEqual(["/assets/"]);
  });

  test("refuses unknown keys and a bad digest", () => {
    expect(SiteManifestSchema.safeParse({ files: [file("/index.html")], extra: 1 }).success).toBe(
      false,
    );
    expect(
      SiteManifestSchema.safeParse({ files: [file("/index.html", "A".repeat(64))] }).success,
    ).toBe(false);
    expect(SiteManifestSchema.safeParse({ files: [] }).success).toBe(false);
  });

  test("brand tokens are hex and nav hrefs are site paths or https", () => {
    const tokens = {
      primary: "#aa0044",
      background: "#fff",
      foreground: "#111111",
      accent: "#00ff00",
    };
    const ok = {
      files: [file("/index.html")],
      brand: {
        tokens,
        nav: [
          { label: "Home", href: "/" },
          { label: "Blog", href: "https://blog.example.com/" },
        ],
      },
    };
    expect(SiteManifestSchema.safeParse(ok).success).toBe(true);
    const red = { ...tokens, primary: "red" };
    expect(
      SiteManifestSchema.safeParse({ files: [file("/index.html")], brand: { tokens: red } })
        .success,
    ).toBe(false);
    for (const href of [
      "http://blog.example.com/",
      "javascript:alert(1)",
      "/../x",
      "//evil.example.com/x",
    ]) {
      const bad = { files: [file("/index.html")], brand: { nav: [{ label: "X", href }] } };
      expect(SiteManifestSchema.safeParse(bad).success).toBe(false);
    }
    const nine = Array.from({ length: 9 }, () => ({ label: "X", href: "/" }));
    expect(
      SiteManifestSchema.safeParse({ files: [file("/index.html")], brand: { nav: nine } }).success,
    ).toBe(false);
  });
});

describe("brand fonts", () => {
  const tokens = { primary: "#000", background: "#fff", foreground: "#000", accent: "#f00" };
  const parse = (font: Record<string, string>) =>
    SiteManifestSchema.safeParse({
      files: [file("/index.html")],
      brand: { tokens: { ...tokens, ...font } },
    }).success;

  test("a plain font family name is accepted", () => {
    expect(parse({ fontHeading: "DM Serif Display", fontBody: "Nunito" })).toBe(true);
    expect(parse({ fontBody: "Source Sans 3" })).toBe(true);
  });

  test("a font name carrying CSS or markup is refused", () => {
    for (const font of [
      "x;}body{display:none",
      "</style><script>",
      "Inter'",
      'Inter"',
      "a\\62",
      "url(x)",
      " Inter",
    ]) {
      expect(parse({ fontHeading: font })).toBe(false);
      expect(parse({ fontBody: font })).toBe(false);
    }
  });
});
