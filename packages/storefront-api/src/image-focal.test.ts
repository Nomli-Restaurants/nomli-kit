import { describe, expect, test } from "bun:test";
import {
  focalAlignment,
  focalObjectPosition,
  IMAGE_FOCALS,
  ImageFocalSchema,
} from "./image-focal.ts";

describe("ImageFocalSchema", () => {
  test("every anchor parses", () => {
    for (const focal of IMAGE_FOCALS) {
      expect(ImageFocalSchema.safeParse(focal).success).toBe(true);
    }
  });

  test("it admits no coordinate", () => {
    expect(ImageFocalSchema.safeParse({ x: 0.5, y: 0.28 }).success).toBe(false);
    expect(ImageFocalSchema.safeParse(0.5).success).toBe(false);
  });

  test("a plausible spelling that is not an anchor is refused", () => {
    for (const wrong of ["centre", "top left", "TOP", "bottom_right"]) {
      expect({ wrong, ok: ImageFocalSchema.safeParse(wrong).success }).toEqual({
        wrong,
        ok: false,
      });
    }
  });
});

describe("focalObjectPosition", () => {
  test("an unset anchor leaves the browser's own centring alone", () => {
    // "center" would give every untouched image an inline style that changes nothing.
    expect(focalObjectPosition(undefined)).toBeUndefined();
  });

  test("every anchor has a CSS position, and none is empty", () => {
    for (const focal of IMAGE_FOCALS) {
      const position = focalObjectPosition(focal);
      expect({ focal, position }).toEqual({ focal, position: expect.any(String) });
      expect(position?.length).toBeGreaterThan(0);
    }
  });

  test("the corners name both axes and the edges name one", () => {
    expect(IMAGE_FOCALS.map((focal) => focalObjectPosition(focal))).toEqual([
      "top left",
      "top",
      "top right",
      "left",
      "center",
      "right",
      "bottom left",
      "bottom",
      "bottom right",
    ]);
  });

  test("no two anchors resolve to the same framing", () => {
    const positions = IMAGE_FOCALS.map((focal) => focalObjectPosition(focal));
    expect(new Set(positions).size).toBe(IMAGE_FOCALS.length);
  });
});

describe("focalAlignment", () => {
  test("an unset anchor is the centre a cover crop already picks", () => {
    expect(focalAlignment(undefined)).toEqual({ x: 0.5, y: 0.5 });
  });

  test("the corners hold both extremes and the edges hold one", () => {
    expect(focalAlignment("top-left")).toEqual({ x: 0, y: 0 });
    expect(focalAlignment("bottom-right")).toEqual({ x: 1, y: 1 });
    expect(focalAlignment("top")).toEqual({ x: 0.5, y: 0 });
    expect(focalAlignment("right")).toEqual({ x: 1, y: 0.5 });
  });

  test("no two anchors resolve to the same framing", () => {
    const seen = IMAGE_FOCALS.map((focal) => JSON.stringify(focalAlignment(focal)));
    expect(new Set(seen).size).toBe(IMAGE_FOCALS.length);
  });

  test("a caller cannot poison the table it read from", () => {
    const held = focalAlignment("top");
    (held as { x: number; y: number }).y = 1;
    expect(focalAlignment("top")).toEqual({ x: 0.5, y: 0 });
  });

  test("every fraction is one CSS understands, since the keywords derive from them", () => {
    for (const focal of IMAGE_FOCALS) {
      const { x, y } = focalAlignment(focal);
      expect({ focal, ok: [0, 0.5, 1].includes(x) && [0, 0.5, 1].includes(y) }).toEqual({
        focal,
        ok: true,
      });
    }
  });
});
