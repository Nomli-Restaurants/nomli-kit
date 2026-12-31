import { z } from "zod";

/** Which part of an image stays in frame under `object-fit: cover`. */
export const IMAGE_FOCALS = [
  "top-left",
  "top",
  "top-right",
  "left",
  "center",
  "right",
  "bottom-left",
  "bottom",
  "bottom-right",
] as const;

export const ImageFocalSchema = z.enum(IMAGE_FOCALS);

export type ImageFocal = z.infer<typeof ImageFocalSchema>;

/** Where an axis is held: 0 the leading edge (left / top), 1 the trailing one. */
type AxisFraction = 0 | 0.5 | 1;

export type FocalAlignment = { x: AxisFraction; y: AxisFraction };

const ALIGNMENT: Readonly<Record<ImageFocal, FocalAlignment>> = {
  "top-left": { x: 0, y: 0 },
  top: { x: 0.5, y: 0 },
  "top-right": { x: 1, y: 0 },
  left: { x: 0, y: 0.5 },
  center: { x: 0.5, y: 0.5 },
  right: { x: 1, y: 0.5 },
  "bottom-left": { x: 0, y: 1 },
  bottom: { x: 0.5, y: 1 },
  "bottom-right": { x: 1, y: 1 },
};

const AXIS_KEYWORDS = {
  x: { 0: "left", 0.5: "center", 1: "right" },
  y: { 0: "top", 0.5: "center", 1: "bottom" },
} as const;

function cssPosition({ x, y }: FocalAlignment): string {
  const horizontal = AXIS_KEYWORDS.x[x];
  const vertical = AXIS_KEYWORDS.y[y];
  if (horizontal === "center") return vertical;
  if (vertical === "center") return horizontal;
  return `${vertical} ${horizontal}`;
}

const CSS_POSITION: Readonly<Record<ImageFocal, string>> = Object.fromEntries(
  IMAGE_FOCALS.map((focal) => [focal, cssPosition(ALIGNMENT[focal])]),
) as Record<ImageFocal, string>;

/** The anchor as `object-position`; undefined when it was never set. */
export function focalObjectPosition(focal: ImageFocal | undefined): string | undefined {
  return focal ? CSS_POSITION[focal] : undefined;
}

/** The anchor as axis fractions, centred when it was never set. */
export function focalAlignment(focal: ImageFocal | undefined): FocalAlignment {
  // A copy, so a caller cannot change the table.
  return { ...ALIGNMENT[focal ?? "center"] };
}
