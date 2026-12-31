import { describe, expect, test } from "bun:test";
import { money, render, summary } from "../test-helpers.tsx";
import { Item } from "./Item.tsx";

describe("Item", () => {
  test("Item shows the name, description, price and badges", () => {
    const { container } = render(
      <Item item={summary({ badges: ["spicy"], compareAt: money(60000) }) as never} />,
    );
    expect(container.querySelector('[data-nomli-part="item-name"]')?.textContent).toBe("Zinger");
    expect(container.textContent).toContain("Crispy");
    expect(container.textContent).toContain("spicy");
    expect(container.querySelector('[data-nomli-part="item-compare-at"]')?.textContent).toBe(
      "Rs 600",
    );
  });

  test("the image alt is empty because the name is next to it", () => {
    const image = {
      url: "https://cdn.test/a.jpg",
      thumbnailUrl: null,
      transformUrl: null,
      focal: "center",
    };
    const { container } = render(<Item item={summary({ image }) as never} />);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("");
  });

  test("an item without a price renders the name only", () => {
    const { container } = render(<Item item={summary({ price: null }) as never} />);
    expect(container.querySelector('[data-nomli-part="item-name"]')?.textContent).toBe("Zinger");
    expect(container.querySelector('[data-nomli-part="price"]')?.textContent).toBe("");
  });

  test("children render in the actions slot", () => {
    const { container } = render(
      <Item item={summary() as never}>
        <button type="button">Go</button>
      </Item>,
    );
    expect(
      container.querySelectorAll('[data-nomli-part="item-actions"] button').length,
    ).toBeGreaterThan(0);
  });
});
