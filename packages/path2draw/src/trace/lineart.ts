import { newShapeId } from "../core/id.ts";
import type { Point } from "../core/stroke.ts";
import type { ShapeDraft } from "../publicInterface.ts";
import { findAreas } from "./areas.ts";
import { type TracedArea, traceLayers } from "./colors.ts";
import { type Drawings, findDrawings, MOST_PIXELS_ALONG } from "./drawings.ts";
import { findFills } from "./fills.ts";
import type { Pause } from "./ink.ts";
import { withinLimit } from "./limits.ts";
import { findLines } from "./lines.ts";
import { findOutlines } from "./outline.ts";
import { COVERED, HALF_COVERED } from "./palette.ts";
import { type Fineness, pathsOfArea } from "./pieces.ts";
import { readPixels } from "./pixels.ts";

const MOST_GROUPS = 50;
const LAYERS_OF_FACES = 32;
const LAYERS = 4 * LAYERS_OF_FACES;

const finenessOfFaces = ({ smallest, tolerance }: Fineness): Fineness => ({
  smallest: Math.max(12, smallest),
  tolerance: Math.max(0.8, tolerance),
});

const finenessOfLines = ({ smallest, tolerance }: Fineness): Fineness => ({
  smallest: Math.max(8, smallest),
  tolerance: Math.max(0.8, 2 * tolerance),
});

async function traceDrawings(
  { field, inked }: Drawings,
  fineness: Fineness,
  scale: number,
  pause: Pause,
): Promise<TracedArea[]> {
  const { width, height } = field;
  const { colors, black } = inked;
  const { owner, lines } = await findFills(inked, field, pause);
  const faces = await traceLayers(
    {
      first: owner,
      second: owner,
      shareOfFirst: new Uint8Array(owner.length).fill(COVERED),
      inks: colors.length - 1,
    },
    colors,
    field,
    finenessOfFaces(fineness),
    scale,
    pause,
    black,
  );
  const layerOfBlackFaces = colors.length - 2;
  const traced = faces.map((face) =>
    black && face.layer === layerOfBlackFaces ? { ...face, layer: 2 * LAYERS_OF_FACES } : face,
  );
  const { smallest, tolerance } = finenessOfLines(fineness);
  for (const [ink, line] of lines) {
    const level = line.map((own) => (own ? COVERED : 0));
    const own = { level, threshold: HALF_COVERED };
    const areas = await findAreas(own, width, height, smallest, pause);
    if (areas.pixels.length < 2) continue;
    const { strokes, thick } = await findLines(areas, width, height, tolerance, scale, pause);
    const color = colors[ink] as string;
    const layer = ink === black ? 2 * LAYERS_OF_FACES + 1 : LAYERS_OF_FACES + 2 * ink;
    if (thick.size) {
      const outlines = await findOutlines(own, areas, width, height, fineness.smallest, pause);
      const tracing = { ink: own, areas, width, ...fineness, scale, pause };
      for (const area of thick) {
        const outline = outlines[area] ?? [];
        const start = outline[0]?.[0] as Point;
        const size = areas.pixels[area] as number;
        for (const d of await pathsOfArea(tracing, area, outline)) {
          traced.push({ layer, size, d, style: { fillStyle: color }, start });
        }
      }
    }
    for (const { d, length, lineWidth, start } of strokes) {
      const style = {
        strokeStyle: color,
        lineWidth,
        lineCap: "round",
        lineJoin: "round",
      } as const;
      traced.push({ layer: layer + 1, size: length, d, style, start });
    }
  }
  return traced;
}

function rankOfObjectAt({ field, objects }: Drawings): (point: Point) => number {
  const NEAR = 3;
  const { width, height } = field;
  const rankOf = new Map(objects.kept.map((object, n) => [object, Math.min(n, MOST_GROUPS - 1)]));
  return ({ x, y }) => {
    const [middleX, middleY] = [Math.round(x), Math.round(y)];
    for (let reach = 0; reach <= NEAR; reach++) {
      for (let ny = Math.max(0, middleY - reach); ny <= middleY + reach && ny < height; ny++) {
        for (let nx = Math.max(0, middleX - reach); nx <= middleX + reach && nx < width; nx++) {
          const rank = rankOf.get(objects.objectAt[ny * width + nx] as number);
          if (rank !== undefined) return rank;
        }
      }
    }
    return 0;
  };
}

export async function traceLineart(
  image: CanvasImageSource,
  colors: number,
  fineness: Fineness,
  mostShapes: number,
  pause: Pause,
): Promise<ShapeDraft[]> {
  const { pixels, scale } = readPixels(image, MOST_PIXELS_ALONG);
  const drawings = await findDrawings(pixels, { colors, smallest: fineness.smallest }, pause);
  const rankAt = rankOfObjectAt(drawings);
  const traced = (await traceDrawings(drawings, fineness, scale, pause))
    .map((shape) => ({ ...shape, layer: rankAt(shape.start) * LAYERS + shape.layer }))
    .sort((a, b) => a.layer - b.layer);
  const kept = withinLimit(traced, mostShapes);
  const groupOf = ({ layer }: { readonly layer: number }) => Math.floor(layer / LAYERS);
  const groups = Array.from({ length: MOST_GROUPS }, () => [newShapeId()]);
  const inGroup = groups.map((_, group) => kept.filter((shape) => groupOf(shape) === group).length);
  return kept.map((shape) => {
    const { d, style } = shape;
    const group = groupOf(shape);
    return (inGroup[group] as number) > 1
      ? { d, style, groups: groups[group] as string[] }
      : { d, style };
  });
}
