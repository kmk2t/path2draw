import type { Point } from "../core/stroke.ts";
import type { Areas } from "./areas.ts";
import { LONGEST_PATH, pathOfOutlines, withFewerPoints } from "./curves.ts";
import type { Ink, Pause } from "./ink.ts";
import { findOutlines } from "./outline.ts";

type Outlines = readonly (readonly Point[])[];

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface Fineness {
  readonly smallest: number;
  readonly tolerance: number;
}

export interface AreaTracing extends Fineness {
  readonly ink: Ink;
  readonly areas: Areas;
  readonly width: number;
  readonly scale: number;
  readonly pause: Pause;
}

function boxAround(outlines: Outlines): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, 0, 0];
  for (const { x, y } of outlines.flat()) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return {
    left: Math.floor(left),
    top: Math.floor(top),
    right: Math.ceil(right),
    bottom: Math.ceil(bottom),
  };
}

function overlappingParts(box: Box, parts: number): Box[] {
  const OVERLAP = 8;
  const { left, top, right, bottom } = box;
  const isWide = right - left > bottom - top;
  const [from, to] = isWide ? [left, right] : [top, bottom];
  const cutAt = (n: number) => Math.round(from + ((to - from) * n) / parts);
  return Array.from({ length: parts }, (_, n) => {
    const start = Math.max(from, cutAt(n) - (n ? OVERLAP : 0));
    const end = cutAt(n + 1);
    return isWide ? { ...box, left: start, right: end } : { ...box, top: start, bottom: end };
  });
}

async function outlinesInside(
  { ink, areas, width, smallest, pause }: AreaTracing,
  area: number,
  { left, top, right, bottom }: Box,
): Promise<Outlines> {
  const across = right - left;
  const down = bottom - top;
  const level = new Uint8Array(across * down);
  const label = new Int32Array(across * down);
  for (let y = 0; y < down; y++) {
    const from = (top + y) * width + left;
    level.set(ink.level.subarray(from, from + across), y * across);
    for (let x = 0; x < across; x++) {
      if (areas.label[from + x] === area) label[y * across + x] = 1;
    }
  }
  const [, outlines = []] = await findOutlines(
    { level, threshold: ink.threshold },
    { label, pixels: [0, 0] },
    across,
    down,
    smallest,
    pause,
  );
  return outlines.map((points) => points.map(({ x, y }) => ({ x: x + left, y: y + top })));
}

export async function pathsOfArea(
  tracing: AreaTracing,
  area: number,
  outlines: Outlines,
): Promise<string[]> {
  const COARSEST = 8;
  const WORTH_IT = 0.8;
  const WELL_FILLED = 0.9 * LONGEST_PATH;
  const { tolerance, scale, pause } = tracing;
  const pathOf = (some: Outlines, coarser: number) =>
    pathOfOutlines(
      some.map((outline) => withFewerPoints(outline, coarser / 2)),
      tolerance * coarser,
      scale,
      pause,
    );

  let coarser = 1;
  let whole = await pathOf(outlines, coarser);
  while (whole.length > LONGEST_PATH && coarser < COARSEST) {
    const next = await pathOf(outlines, coarser * 2);
    if (next.length > whole.length * WORTH_IT) break;
    whole = next;
    coarser *= 2;
  }
  if (whole.length <= LONGEST_PATH) return [whole];

  const pieces: string[] = [];
  const split = async (box: Box, length: number): Promise<void> => {
    for (const part of overlappingParts(box, Math.ceil(length / WELL_FILLED))) {
      const d = await pathOf(await outlinesInside(tracing, area, part), coarser);
      if (d.length > LONGEST_PATH) await split(part, d.length);
      else if (d) pieces.push(d);
    }
  };
  await split(boxAround(outlines), whole.length);
  return pieces;
}
