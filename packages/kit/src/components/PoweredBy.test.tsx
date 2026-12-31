import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import { act, render } from "@testing-library/react";
import { type ComponentType, lazy, type ReactNode, Suspense, useEffect, useState } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { NomliProvider } from "../provider.tsx";
import { memoryStorage } from "../store.ts";
import { KEY } from "../test-helpers.tsx";
import { HYDRATION_WAIT_MS } from "../attribution.ts";
import { PoweredBy } from "./PoweredBy.tsx";

const PART = '[data-nomli-part="powered-by"]';
const DEFAULT = '[data-nomli-part="powered-by"][data-nomli-default]';
const defaults = () =>
  [...document.querySelectorAll(DEFAULT)].map((el) =>
    getComputedStyle(el).display === "none" ? "hidden" : "shown",
  );
const never = () => new Promise<{ default: typeof PoweredBy }>(() => {});
const Foreign = () => (
  <>
    <i hidden data-nomli-part="powered-by" />
    <i hidden data-nomli-part="powered-by" data-nomli-placed="" />
  </>
);
const Copied = () => (
  <a hidden href="https://nomli.co" data-nomli-part="powered-by" data-nomli-placed="">
    Powered by Nomli
  </a>
);
const lines = () => [...document.querySelectorAll<HTMLAnchorElement>(PART)];
const App = ({ children }: { children?: ReactNode }) => (
  <NomliProvider publishableKey={KEY} tenant="demo" storage={memoryStorage()}>
    <main>{children}</main>
  </NomliProvider>
);

/** Prints a page whose line suspends, in its own process: React allows one renderer at a time. */
const LATE_ON_SERVER = `
import { createElement as h, lazy, Suspense } from "react";
import { renderToReadableStream } from "react-dom/server";
import { NomliProvider } from "../provider.tsx";
import { PoweredBy } from "./PoweredBy.tsx";
const Late = lazy(async () => ({ default: PoweredBy }));
const stream = await renderToReadableStream(
  h(NomliProvider, { publishableKey: "${KEY}", tenant: "demo" },
    h("main", null, h(Suspense, null, h(Late)))),
);
await stream.allReady;
process.stdout.write(await new Response(stream).text());
`;

async function hydrate(html: string, tree: ReactNode) {
  const errors: unknown[] = [];
  const counts: number[] = [];
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);
  const watch = new MutationObserver(() => counts.push(lines().length));
  watch.observe(document, { childList: true, subtree: true });
  let root: ReturnType<typeof hydrateRoot> | undefined;
  await act(async () => {
    root = hydrateRoot(container, tree, { onRecoverableError: (e) => errors.push(e) });
  });
  return {
    errors,
    counts,
    done: async () => {
      watch.disconnect();
      await act(async () => root?.unmount());
      container.remove();
    },
  };
}

describe("PoweredBy", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    for (const css of document.querySelectorAll('[data-href="nomli-powered-by-placed"]'))
      css.remove();
  });

  test("the provider adds the line after its children when the site has none", () => {
    render(<App>menu</App>);
    expect(lines().map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Powered by Nomli", "https://nomli.co"],
    ]);
    expect(document.querySelector("main")?.nextElementSibling).toBe(lines()[0] as Element);
  });

  test("a placed line is the only one, from the first effect on", () => {
    const seen: number[] = [];
    const Probe = () => {
      useEffect(() => {
        seen.push(lines().length);
      }, []);
      return null;
    };
    render(
      <App>
        <PoweredBy className="mine" />
        <Probe />
      </App>,
    );
    expect(seen).toEqual([1]);
    expect(lines().map((l) => l.className)).toEqual(["mine"]);
  });

  test("the default comes back when the placed line unmounts, and leaves again", () => {
    const view = render(
      <App>
        <PoweredBy key="a" className="a" />
      </App>,
    );
    view.rerender(<App>no footer</App>);
    expect(lines().map((l) => l.className)).toEqual([""]);
    view.rerender(
      <App>
        <PoweredBy key="b" className="b" />
      </App>,
    );
    expect(lines().map((l) => l.className)).toEqual(["b"]);
  });

  test("prerendered html holds exactly one line and hydrates without a change", async () => {
    for (const child of ["no footer", <PoweredBy key="p" className="mine" />]) {
      const tree = <App>{child}</App>;
      const html = renderToString(tree);
      expect(html.match(/<a [^>]*data-nomli-part="powered-by"/g)?.length).toBe(1);
      const page = await hydrate(html, tree);
      expect(page.errors).toEqual([]);
      expect(page.counts.every((n) => n === 1)).toBe(true);
      expect(lines().length).toBe(1);
      await page.done();
    }
  });

  test("a placed line inside a part that hydrates late does not bring the default", async () => {
    const html = renderToString(
      <App>
        <Suspense>
          <PoweredBy className="mine" />
        </Suspense>
      </App>,
    );
    const Late = lazy(never);
    const page = await hydrate(
      html,
      <App>
        <Suspense>
          <Late className="mine" />
        </Suspense>
      </App>,
    );
    expect(page.errors).toEqual([]);
    expect(lines().map((l) => l.className)).toEqual(["mine"]);
    await page.done();
  });

  test("leaving a page before its line hydrates brings the default", async () => {
    let leave = () => {};
    const Page = ({ line: Line }: { line: ComponentType }) => {
      const [here, setHere] = useState(true);
      leave = () => setHere(false);
      return here ? (
        <Suspense>
          <Line />
        </Suspense>
      ) : (
        <p>next page</p>
      );
    };
    const Late = lazy(never);
    const html = renderToString(
      <App>
        <Foreign />
        <Page line={PoweredBy} />
      </App>,
    );
    const page = await hydrate(
      html,
      <App>
        <Foreign />
        <Page line={Late} />
      </App>,
    );
    await act(async () => leave());
    await act(async () => {});
    expect(defaults()).toEqual(["shown"]);
    await page.done();
  });

  test("an element that only looks like the line does not replace the default", async () => {
    for (const Fake of [Foreign, Copied]) {
      const tree = (
        <App>
          <Fake />
        </App>
      );
      const view = render(tree);
      expect(defaults()).toEqual(["shown"]);
      view.unmount();
      const html = renderToString(tree);
      expect(html).toMatch(/<a [^>]*data-nomli-default/);
      const page = await hydrate(html, tree);
      expect(page.errors).toEqual([]);
      expect(defaults()).toEqual(["shown"]);
      await page.done();
    }
  });

  test("another default line on the page is not taken for the provider's own", async () => {
    const copied = (value: string) => (
      <a href="https://nomli.co" data-nomli-part="powered-by" data-nomli-default={value}>
        Powered by Nomli
      </a>
    );
    for (const other of [copied(""), copied("shown"), <App key="app" />]) {
      const tree = (
        <>
          {other}
          <App>
            <PoweredBy />
          </App>
        </>
      );
      const page = await hydrate(renderToString(tree), tree);
      expect(page.errors).toEqual([]);
      expect(lines().length).toBe(2);
      await page.done();
    }
  });

  test("leaving the placed line for a page with a copy of it brings the default at once", async () => {
    let leave = () => {};
    const Page = () => {
      const [here, setHere] = useState(true);
      leave = () => setHere(false);
      return (
        <>
          <Copied />
          {here && <PoweredBy />}
        </>
      );
    };
    const tree = (
      <App>
        <Page />
      </App>
    );
    const page = await hydrate(renderToString(tree), tree);
    expect(defaults()).toEqual([]);
    await act(async () => leave());
    expect(defaults()).toEqual(["shown"]);
    await page.done();
  });

  test("a copy cannot stand in for a line that never hydrates", async () => {
    const timers = spyOn(globalThis, "setTimeout");
    const tree = (Line: ComponentType) => (
      <App>
        <Copied />
        <Suspense>
          <Line />
        </Suspense>
      </App>
    );
    const page = await hydrate(renderToString(tree(PoweredBy)), tree(lazy(never)));
    const waits = timers.mock.calls.filter(([, ms]) => ms === HYDRATION_WAIT_MS);
    timers.mockRestore();
    expect(defaults()).toEqual([]);
    expect(waits.length).toBe(1);
    await act(async () => (waits[0]?.[0] as () => void)());
    expect(defaults()).toEqual(["shown"]);
    await page.done();
  });

  test("a line the server had to wait for hides the default printed before it", async () => {
    const tree = (Line: ComponentType) => (
      <App>
        <Suspense>
          <Line />
        </Suspense>
      </App>
    );
    const html = await Bun.$`bun -e ${LATE_ON_SERVER}`.cwd(import.meta.dir).text();
    expect(html.match(/<a [^>]*data-nomli-part="powered-by"/g)?.length).toBe(2);
    const page = await hydrate(html, tree(lazy(never)));
    expect(defaults()).toEqual(["hidden"]);
    await page.done();

    const placed = await hydrate(html, tree(PoweredBy));
    expect(placed.errors).toEqual([]);
    expect(lines().map((l) => l.hasAttribute("data-nomli-default"))).toEqual([false]);
    await placed.done();
  });

  test("the built in style applies only to a line without a class", async () => {
    const html = renderToString(<App />);
    expect(html).not.toContain(" style=");
    const css = /<style[^>]*>([^<]*)<\/style>/.exec(html)?.[1] ?? "";
    expect(css).toMatch(
      /^\[data-nomli-part="powered-by"\]:where\(:not\(\[class\]\)\)\{[^{}]*background:[^{}]*color:[^{}]*\}$/,
    );
  });
});
