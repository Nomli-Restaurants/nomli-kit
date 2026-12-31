import { describe, expect, test } from "bun:test";
import { render } from "../test-helpers.tsx";
import { Image } from "./Image.tsx";

const image = (over: Record<string, unknown> = {}) => ({
  url: "https://cdn.test/a.jpg",
  thumbnailUrl: null,
  transformUrl: "https://cdn.test/a.jpg?w={width}",
  focal: "center" as const,
  ...over,
});

describe("Image", () => {
  test("Image builds srcset from the transform url and positions the focal point", () => {
    const { container } = render(<Image image={image({ focal: "top-left" })} alt="Zinger" />);
    const img = container.querySelector("img");
    expect(img?.getAttribute("srcset")).toContain("https://cdn.test/a.jpg?w=320 320w");
    expect(img?.getAttribute("srcset")).toContain("https://cdn.test/a.jpg?w=1200 1200w");
    expect(img?.getAttribute("srcset")).not.toContain("{width}");
    expect(img?.getAttribute("src")).not.toContain("{width}");
    expect(img?.style.objectPosition).toBe("top left");
    expect(img?.getAttribute("alt")).toBe("Zinger");
  });

  test("custom widths replace the defaults", () => {
    const { container } = render(<Image image={image()} alt="" widths={[100, 200]} />);
    expect(container.querySelector("img")?.getAttribute("srcset")).toBe(
      "https://cdn.test/a.jpg?w=100 100w, https://cdn.test/a.jpg?w=200 200w",
    );
  });

  test("an image with no transform url uses the plain url and no srcset", () => {
    const { container } = render(<Image image={image({ transformUrl: null })} alt="" />);
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://cdn.test/a.jpg");
    expect(img?.hasAttribute("srcset")).toBe(false);
  });

  test("no image renders nothing", () => {
    const { container } = render(<Image image={null} alt="" />);
    expect(container.querySelectorAll("img").length).toBe(0);
  });
});
