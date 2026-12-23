import type { Point } from "../core/stroke.ts";
import { findAreas } from "./areas.ts";
import type { Pause, Pixels } from "./ink.ts";
import type { Traced } from "./limits.ts";
import { findOutlines } from "./outline.ts";
import { COVERED, type Colored, HALF_COVERED } from "./palette.ts";
import { type Fineness, pathsOfArea } from "./pieces.ts";

export interface TracedArea extends Traced {
  readonly start: Point;
}

function bottomFirst({ first, inks }: Colored, top: number): number[] {
  const pixels = new Array<number>(inks + 1).fill(0);
  for (const label of first) (pixels[label] as number)++;
  return pixels
    .map((_, label) => label)
    .slice(1)
    .sort(
      (a, b) =>
        Number(a === top) - Number(b === top) || (pixels[b] as number) - (pixels[a] as number),
    );
}

function fillLayer(
  { first, second, shareOfFirst }: Colored,
  heights: Int8Array,
  height: number,
  level: Uint8Array,
  own: Uint8Array,
): void {
  for (let at = 0; at < level.length; at++) {
    const share = shareOfFirst[at] as number;
    let covered = (heights[first[at] as number] as number) >= height ? share : 0;
    if ((heights[second[at] as number] as number) >= height) covered += 255 - share;
    level[at] = covered;
    own[at] = heights[first[at] as number] === height ? 1 : 0;
  }
}

export function meanColors(
  { data }: Pixels,
  labels: number,
  labelAt: (at: number) => number,
  isSure: (at: number) => boolean,
): string[] {
  const sums = Array.from({ length: (labels + 1) * 2 }, () => [0, 0, 0, 0]);
  for (let at = 0; at * 4 < data.length; at++) {
    const label = labelAt(at);
    if (!label) continue;
    const sum = sums[label * 2 + (isSure(at) ? 1 : 0)] as number[];
    for (let c = 0; c < 3; c++) (sum[c] as number) += data[at * 4 + c] as number;
    (sum[3] as number)++;
  }
  return Array.from({ length: labels + 1 }, (_, label) => {
    const [unsure = [], sure = []] = sums.slice(label * 2);
    const [r = 0, g = 0, b = 0, count] = sure[3] ? sure : unsure;
    const hex = [r, g, b].map((v) =>
      Math.round(v / (count || 1))
        .toString(16)
        .padStart(2, "0"),
    );
    return `#${hex.join("")}`;
  });
}

export const colorsOfInks = (image: Pixels, { first, shareOfFirst, inks }: Colored): string[] =>
  meanColors(
    image,
    inks,
    (at) => first[at] as number,
    (at) => shareOfFirst[at] === COVERED,
  );

export async function traceLayers(
  colored: Colored,
  colors: readonly string[],
  { width, height }: Pick<Pixels, "width" | "height">,
  { smallest, tolerance }: Fineness,
  scale: number,
  pause: Pause,
  top = 0,
): Promise<TracedArea[]> {
  const order = bottomFirst(colored, top);
  const heights = new Int8Array(colored.inks + 1).fill(-1);
  order.forEach((ink, n) => {
    heights[ink] = n;
  });
  const level = new Uint8Array(width * height);
  const own = new Uint8Array(width * height);
  const traced: TracedArea[] = [];
  for (const [layer, color] of order.entries()) {
    fillLayer(colored, heights, layer, level, own);
    await pause();
    const ink = { level, threshold: HALF_COVERED };
    const areas = await findAreas(ink, width, height, smallest, pause, own);
    if (areas.pixels.length < 2) continue;
    const outlines = await findOutlines(ink, areas, width, height, smallest, pause);
    const tracing = { ink, areas, width, smallest, tolerance, scale, pause };
    for (let area = 1; area < outlines.length; area++) {
      const size = areas.pixels[area] as number;
      const style = { fillStyle: colors[color] as string };
      const start = outlines[area]?.[0]?.[0] as Point;
      for (const d of await pathsOfArea(tracing, area, outlines[area] ?? [])) {
        traced.push({ layer, size, d, style, start });
      }
    }
  }
  return traced;
}
