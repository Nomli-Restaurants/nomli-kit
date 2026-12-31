import { afterEach, describe, expect, test } from "bun:test";
import { act, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { Seo, type SeoProps } from "./Seo.tsx";

afterEach(() => {
  document.head.innerHTML = "";
});

const OURS =
  '<title data-nomli-seo>Demo Cafe</title><meta data-nomli-seo name="description" content="Ours">' +
  '<meta data-nomli-seo property="og:title" content="Demo Cafe">';
const ours = () => [...document.querySelectorAll("[data-nomli-seo]")].map((el) => el.outerHTML);

describe("Seo", () => {
  test("prints only what it is given, with no provider", () => {
    expect(renderToString(<Seo />)).toBe("");
    expect(renderToString(<Seo title="Menu" />)).toBe("<title>Menu</title>");
    expect(renderToString(<Seo description="Burgers" />)).toBe(
      '<meta name="description" content="Burgers"/>',
    );
    expect(renderToString(<Seo canonical="https://demo.test/menu" />)).toBe(
      '<link rel="canonical" href="https://demo.test/menu"/>',
    );
  });

  test("in the browser it replaces our tag of each kind it prints", () => {
    document.head.innerHTML = OURS;
    render(<Seo title="Menu" />);
    expect(document.title).toBe("Menu");
    expect(document.querySelectorAll("title")).toHaveLength(1);
    expect(ours()).toHaveLength(2);
  });

  test("a description replaces ours and leaves our title", () => {
    document.head.innerHTML = OURS;
    render(<Seo description="Burgers" />);
    const all = [...document.querySelectorAll('meta[name="description"]')];
    expect(all.map((el) => el.getAttribute("content"))).toEqual(["Burgers"]);
    expect(document.title).toBe("Demo Cafe");
  });

  test("a page hydrates over our tags with no error and keeps them", async () => {
    const page = (
      <html lang="en">
        <head>
          <meta charSet="utf-8" />
          <link rel="stylesheet" href="/a.css" />
        </head>
        <body>
          <Seo canonical="https://demo.test/" />
          <main>Hello</main>
        </body>
      </html>
    );
    const html = renderToString(page).replace("<head>", `<head>${OURS}`);
    const doc = new DOMParser().parseFromString(`<!doctype html>${html}`, "text/html");
    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(doc, page, { onRecoverableError: (e) => errors.push(e) });
    });
    expect(errors).toEqual([]);
    expect(doc.querySelectorAll("[data-nomli-seo]")).toHaveLength(3);
    expect(doc.querySelector("main")?.textContent).toBe("Hello");
  });

  test("with nothing to print it removes nothing", () => {
    document.head.innerHTML = OURS;
    render(<Seo canonical="https://demo.test/" />);
    expect(ours()).toHaveLength(3);
  });
});

describe("Seo over a page React takes over", () => {
  const SAME = '<meta data-nomli-seo name="description" content="Burgers">';
  const Page = (props: { seo: SeoProps | null; children?: ReactNode }) => (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
      </head>
      <body>
        {props.children}
        {props.seo ? <Seo {...props.seo} /> : null}
        <main>Hello</main>
      </body>
    </html>
  );
  const FULL = { title: "Menu", description: "Burgers" };
  const errors: unknown[] = [];
  let root: Root | null = null;

  /** The prerendered shell has no tags of its own, so it holds only ours. */
  async function hydrate(page: ReactNode, tags = OURS) {
    errors.length = 0;
    const shell = renderToString(<Page seo={null} />).replace("<head>", `<head>${tags}`);
    document.documentElement.innerHTML = shell.replace(/^<html[^>]*>|<\/html>$/g, "");
    document.documentElement.lang = "en";
    await act(async () => {
      root = hydrateRoot(document, page, { onRecoverableError: (e) => errors.push(e) });
    });
  }
  const show = async (page: ReactNode) => {
    try {
      await act(async () => root?.render(page));
    } catch (error) {
      errors.push(error);
    }
  };
  const titles = () => [...document.querySelectorAll("title")].map((el) => el.textContent);
  const descriptions = () =>
    [...document.querySelectorAll('meta[name="description"]')].map((el) =>
      el.getAttribute("content"),
    );
  const expectTags = (title: string[], description: string[]) => {
    expect([titles(), descriptions(), errors]).toEqual([title, description, []]);
  };

  afterEach(async () => {
    await show(null);
    root = null;
    document.documentElement.innerHTML = "<head></head><body></body>";
  });

  test.each([
    ["our title and description", OURS],
    ["a description the same as its own", OURS.replace(/<meta[^>]*description[^>]*>/, SAME)],
  ])("over %s, only its own are left, whatever comes next", async (_name, tags) => {
    await hydrate(<Page seo={FULL} />, tags);
    expectTags(["Menu"], ["Burgers"]);
    await show(<Page seo={{ title: "Deals", description: "Two for one" }} />);
    expectTags(["Deals"], ["Two for one"]);
    await show(<Page seo={null} />);
    expectTags([], []);
    await show(<Page seo={FULL} />);
    expectTags(["Menu"], ["Burgers"]);
    await show(<Page key="other" seo={{ title: "About", description: "Us" }} />);
    expectTags(["About"], ["Us"]);
  });

  test("a title that arrives later replaces ours", async () => {
    await hydrate(<Page seo={{ canonical: "https://demo.test/" }} />);
    expectTags(["Demo Cafe"], ["Ours"]);
    await show(<Page seo={FULL} />);
    expectTags(["Menu"], ["Burgers"]);
    await show(<Page seo={null} />);
    expectTags([], []);
  });

  test("a title of the page's own that took ours over is left to React", async () => {
    await hydrate(
      <Page seo={FULL}>
        <title>Shop</title>
      </Page>,
    );
    expect(titles().sort()).toEqual(["Menu", "Shop"]);
    await show(<Page seo={null} />);
    expectTags([], []);
  });

  test("the title it took over no longer carries our mark", async () => {
    await hydrate(<Page seo={FULL} />, OURS.replace(/<meta[^>]*description[^>]*>/, SAME));
    expect(ours()).toEqual(['<meta data-nomli-seo="" property="og:title" content="Demo Cafe">']);
  });

  test("rendered with no hydration it replaces ours and unmounts cleanly", async () => {
    document.head.innerHTML = OURS;
    const host = document.body.appendChild(document.createElement("div"));
    errors.length = 0;
    await act(async () => {
      root = createRoot(host);
      root.render(<Seo {...FULL} />);
    });
    expectTags(["Menu"], ["Burgers"]);
    await show(<Seo title="Deals" />);
    expectTags(["Deals"], []);
    await show(null);
    expectTags([], []);
    await show(<Seo {...FULL} />);
    expectTags(["Menu"], ["Burgers"]);
  });
});
