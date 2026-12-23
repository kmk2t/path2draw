import type { ShapeDraft } from "../publicInterface.ts";
import { type Areas, findAreas } from "./areas.ts";
import { pathOfOutlines } from "./curves.ts";
import type { Pause, Pixels } from "./ink.ts";
import { findOutlines } from "./outline.ts";
import { type Colored, findColors } from "./palette.ts";

export interface ColorTracing {
  readonly scale: number;
  readonly colors: number;
  readonly smallest: number;
  readonly tolerance: number;
  readonly mostShapes: number;
  readonly pause: Pause;
}

interface Traced {
  readonly layer: number;
  readonly pixels: number;
  readonly sum: readonly [r: number, g: number, b: number, count: number];
  readonly d: string;
}

const THRESHOLD = 128;

function bottomFirst({ first, inks }: Colored): number[] {
  const pixels = new Array<number>(inks + 1).fill(0);
  for (const label of first) (pixels[label] as number)++;
  return pixels
    .map((_, label) => label)
    .slice(1)
    .sort((a, b) => (pixels[b] as number) - (pixels[a] as number));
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

function colorsOf(
  image: Pixels,
  { label, pixels }: Areas,
  own: Uint8Array,
  shareOfFirst: Uint8Array,
): Traced["sum"][] {
  const whole = pixels.map((): [number, number, number, number] => [0, 0, 0, 0]);
  const mixed = pixels.map((): [number, number, number, number] => [0, 0, 0, 0]);
  for (let at = 0; at < label.length; at++) {
    const area = label[at] as number;
    if (!area || !own[at]) continue;
    const sum = (shareOfFirst[at] === 255 ? whole : mixed)[area] as [
      number,
      number,
      number,
      number,
    ];
    for (let c = 0; c < 3; c++) (sum[c] as number) += image.data[at * 4 + c] as number;
    sum[3]++;
  }
  return whole.map((sum, area) => (sum[3] ? sum : (mixed[area] as Traced["sum"])));
}

async function traceLayers(
  image: Pixels,
  colored: Colored,
  { scale, smallest, tolerance, pause }: ColorTracing,
): Promise<Traced[]> {
  const { width, height } = image;
  const order = bottomFirst(colored);
  const heights = new Int8Array(colored.inks + 1).fill(-1);
  order.forEach((ink, n) => {
    heights[ink] = n;
  });
  const level = new Uint8Array(width * height);
  const own = new Uint8Array(width * height);
  const traced: Traced[] = [];
  for (let layer = 0; layer < order.length; layer++) {
    fillLayer(colored, heights, layer, level, own);
    await pause();
    const ink = { level, threshold: THRESHOLD };
    const areas = await findAreas(ink, width, height, smallest, pause, own);
    if (areas.pixels.length < 2) continue;
    const outlines = await findOutlines(ink, areas, width, height, smallest, pause);
    const sums = colorsOf(image, areas, own, colored.shareOfFirst);
    for (let area = 1; area < outlines.length; area++) {
      const d = await pathOfOutlines(outlines[area] ?? [], tolerance, scale, pause);
      const pixels = areas.pixels[area] as number;
      traced.push({ layer, pixels, sum: sums[area] as Traced["sum"], d });
    }
  }
  return traced;
}

function joined(shapes: readonly Traced[]): Traced {
  const sum = [0, 0, 0, 0] as [number, number, number, number];
  for (const shape of shapes) {
    for (let c = 0; c < sum.length; c++) (sum[c] as number) += shape.sum[c] as number;
  }
  return {
    layer: shapes[0]?.layer ?? 0,
    pixels: shapes.reduce((all, shape) => all + shape.pixels, 0),
    sum,
    d: shapes.map((shape) => shape.d).join(""),
  };
}

function withinLimit(traced: readonly Traced[], most: number): Traced[] {
  if (traced.length <= most) return [...traced];
  const bySize = [...traced].sort((a, b) => a.pixels - b.pixels);
  const layers = new Set<number>();
  let small = 0;
  while (small < bySize.length && traced.length - small + layers.size > most) {
    layers.add((bySize[small++] as Traced).layer);
  }
  const shared = new Set(bySize.slice(0, small));
  const out: Traced[] = [];
  for (const layer of new Set(traced.map((shape) => shape.layer))) {
    const ofLayer = traced.filter((shape) => shape.layer === layer);
    out.push(...ofLayer.filter((shape) => !shared.has(shape)));
    const rest = ofLayer.filter((shape) => shared.has(shape));
    if (rest.length) out.push(joined(rest));
  }
  return out;
}

export function hexOf([r, g, b, count]: readonly [number, number, number, number]): string {
  const hex = [r, g, b].map((v) =>
    Math.round(v / count)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${hex.join("")}`;
}

export async function traceColors(image: Pixels, tracing: ColorTracing): Promise<ShapeDraft[]> {
  const colored = await findColors(image, tracing.colors, tracing.smallest, tracing.pause);
  if (!colored) return [];
  const traced = await traceLayers(image, colored, tracing);
  return withinLimit(traced, tracing.mostShapes).map(({ d, sum }) => ({
    d,
    style: { fillStyle: hexOf(sum) },
  }));
}
