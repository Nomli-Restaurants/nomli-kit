import { afterEach, describe, expect, test } from "bun:test";
import {
  BRANCH_A,
  BRANCH_B,
  branch,
  fakeApi,
  renderIn,
  summary,
  waitFor,
} from "../test-helpers.tsx";
import { Menu } from "./Menu.tsx";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const api = (menu: unknown = null) =>
  fakeApi({
    branches: () => ({ body: { branches: [branch(BRANCH_A), branch(BRANCH_B)] } }),
    menu: () => ({
      body: menu ?? {
        branchId: BRANCH_A,
        categories: [
          { id: "c1", name: "Burgers", slug: "burgers", items: [summary()] },
          { id: "c2", name: "Empty", slug: "empty", items: [] },
        ],
      },
    }),
  }).install();

describe("Menu", () => {
  test("Menu lists categories with their items and prices", async () => {
    api();
    const { container } = renderIn(<Menu />);
    await waitFor(() => container.querySelector('[data-nomli-part="item-name"]'));
    expect(container.querySelector('[data-nomli-part="category-name"]')?.textContent).toBe(
      "Burgers",
    );
    expect(container.textContent).toContain("Rs 450");
  });

  test("a category with no items is not rendered", async () => {
    api();
    const { container } = renderIn(<Menu />);
    await waitFor(() => container.querySelector('[data-nomli-part="item-name"]'));
    expect(container.textContent).not.toContain("Empty");
  });

  test("the renderItem prop replaces the default item", async () => {
    api();
    const { container } = renderIn(<Menu renderItem={(item) => <i>{`x-${item.slug}`}</i>} />);
    await waitFor(() => container.querySelector("i"));
    expect(container.querySelector("i")?.textContent).toBe("x-zinger");
    expect(container.querySelectorAll('[data-nomli-part="item-name"]').length).toBe(0);
  });

  test("renderCategory replaces the section and receives the items", async () => {
    api();
    const { container } = renderIn(
      <Menu renderCategory={(c, items) => <div data-x={c.slug}>{items}</div>} />,
    );
    await waitFor(() => container.querySelector("[data-x]"));
    expect(container.querySelector("[data-x]")?.getAttribute("data-x")).toBe("burgers");
    expect(container.querySelectorAll('[data-nomli-part="category"]').length).toBe(0);
    expect(container.querySelectorAll('[data-nomli-part="item-name"]').length).toBeGreaterThan(0);
  });

  test("renderCategory returning null hides the category", async () => {
    api();
    const { container } = renderIn(<Menu renderCategory={() => null} />);
    await waitFor(() => container.querySelector('[data-nomli-part="menu"]'));
    expect(container.querySelectorAll('[data-nomli-part="item-name"]').length).toBe(0);
    expect(container.querySelectorAll('[data-nomli-part="category"]').length).toBe(0);
  });

  test("an explicit branch id is the one requested", async () => {
    const fake = fakeApi({
      branches: () => ({ body: { branches: [branch(BRANCH_A), branch(BRANCH_B)] } }),
      menu: () => ({ body: { branchId: BRANCH_B, categories: [] } }),
    });
    fake.install();
    const { container } = renderIn(<Menu branchId={BRANCH_B} />);
    await waitFor(() => container.querySelector('[data-nomli-part="menu"]'));
    const asked = fake.calls.filter((c) => c.url.pathname.endsWith("/menu"));
    expect(asked.map((c) => c.url.searchParams.get("branchId"))).toEqual([BRANCH_B]);
  });

  test("a failed menu shows the error message", async () => {
    fakeApi({
      branches: () => ({ body: { branches: [branch(BRANCH_A)] } }),
      menu: () => ({ status: 500, body: { code: "x", title: "boom" } }),
    }).install();
    const { container } = renderIn(<Menu />);
    await waitFor(() => container.querySelector('[role="alert"]'));
  });
});
