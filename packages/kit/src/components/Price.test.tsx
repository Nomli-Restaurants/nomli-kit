import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { money, render } from "../test-helpers.tsx";
import { Price } from "./Price.tsx";

describe("Price", () => {
  test("Price never renders a number during server render", () => {
    const html = renderToString(<Price money={money(45000)} />);
    expect(html.replace(/<[^>]*>/g, "")).not.toMatch(/\d/);
    expect(html).toContain('data-nomli-part="price"');
  });

  test("Price shows the server's formatted string", () => {
    const { container } = render(<Price money={{ ...money(45000), formatted: "PKR 450" }} />);
    expect(container.textContent).toBe("PKR 450");
  });

  test("Price without data renders an empty placeholder of fixed width", () => {
    const { container } = render(<Price money={null} />);
    const el = container.querySelector<HTMLElement>('[data-nomli-part="price"]');
    expect(el?.textContent).toBe("");
    expect(el?.style.width).not.toBe("");
  });

  test("a render prop receives the formatted string", () => {
    const { container } = render(
      <Price money={money(100)}>{(formatted) => <b>{`[${formatted}]`}</b>}</Price>,
    );
    expect(container.querySelector("b")?.textContent).toBe("[Rs 1]");
  });
});
