import type { Drawing, DrawingData } from "../index.ts";

export const isInfiniteData = (data: DrawingData): boolean =>
  (data as { infinite?: unknown }).infinite === true;

export const isInfinite = (drawing: Pick<Drawing, "width">): boolean =>
  !Number.isFinite(drawing.width);
