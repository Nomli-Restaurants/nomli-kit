import { type Image as ImageData, WIDTH_PLACEHOLDER } from "@nomli/storefront-api";
import { focalObjectPosition } from "@nomli/storefront-api/image-focal";
import type { ImgHTMLAttributes } from "react";

export const DEFAULT_IMAGE_WIDTHS = [320, 480, 640, 800, 1200];
const FALLBACK_WIDTH = 800;

export type ImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet" | "alt"> & {
  image: ImageData | null | undefined;
  alt: string;
  widths?: number[];
};

export function Image({ image, alt, widths = DEFAULT_IMAGE_WIDTHS, style, ...rest }: ImageProps) {
  if (!image) return null;
  const at = (w: number) => (image.transformUrl as string).replaceAll(WIDTH_PLACEHOLDER, String(w));
  const sized = image.transformUrl !== null;
  return (
    <img
      data-nomli-part="image"
      loading="lazy"
      decoding="async"
      {...rest}
      alt={alt}
      src={sized ? at(FALLBACK_WIDTH) : image.url}
      srcSet={sized ? widths.map((w) => `${at(w)} ${w}w`).join(", ") : undefined}
      style={{ objectFit: "cover", objectPosition: focalObjectPosition(image.focal), ...style }}
    />
  );
}
