import type { Bounds } from "./bounds.ts";

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

export function pixelsWithin(
  width: number,
  height: number,
  limit: number,
): { width: number; height: number } {
  const factor = Math.min(1, limit / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

export function boxInArea(
  area: Bounds,
  width: number,
  height: number,
): { width: number; height: number; x: number; y: number } {
  const sized = area.width > 0 && area.height > 0;
  const factor = sized ? Math.min(area.width / width, area.height / height) : 1;
  const [boxWidth, boxHeight] = [width * factor, height * factor];
  return {
    width: round3(boxWidth),
    height: round3(boxHeight),
    x: round3(area.x + (sized ? (area.width - boxWidth) / 2 : 0)),
    y: round3(area.y + (sized ? (area.height - boxHeight) / 2 : 0)),
  };
}
