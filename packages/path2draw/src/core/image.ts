import type { Shape, ShapeImage } from "./types.ts";

export const INLINE_RASTER_DATA_URL =
  /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

export const isImageSrc = (src: unknown): src is string =>
  typeof src === "string" && INLINE_RASTER_DATA_URL.test(src);

export const imageOf = (shape: Shape): ShapeImage | undefined =>
  shape.type === "path" ? shape.image : undefined;
