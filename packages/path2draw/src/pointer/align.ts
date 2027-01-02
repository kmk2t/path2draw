import { given, pathsOf, shapeIdsOf } from "../core/groups.ts";
import type { Drawing, ShapeAlignment, ShapeData } from "../publicInterface.ts";
import { checkIds } from "./attach.ts";
import { cornersOf, selectionBoxOf } from "./frame.ts";
import { touchable } from "./hit.ts";
import { alignIn, frozenShapes, isDestroyed } from "./internals.ts";
import { shapeFromData } from "./shape-data.ts";

type Axis = 0 | 1;

const ALIGNMENTS: Readonly<Record<ShapeAlignment, readonly [axis: Axis, place?: number]>> = {
  left: [0, 0],
  center: [0, 0.5],
  right: [0, 1],
  top: [1, 0],
  middle: [1, 0.5],
  bottom: [1, 1],
  spaceHorizontally: [0],
  spaceVertically: [1],
};

interface Part {
  readonly ids: readonly string[];
  readonly min: number;
  readonly max: number;
}

const sizeOf = ({ min, max }: Part): number => max - min;

function partsAlong(axis: Axis, drawing: Drawing, ids: readonly string[]): Part[] {
  const all = drawing.shapes;
  const { shapes, whole } = given(all, shapeIdsOf(all, ids));
  const members = new Map<string | ShapeData, ShapeData[]>();
  for (const shape of shapes) {
    const key = pathsOf(shape).find(whole) ?? shape;
    const others = members.get(key);
    if (others) others.push(shape);
    else members.set(key, [shape]);
  }
  const frozen = frozenShapes(drawing);
  return [...members.values()].flatMap((part) => {
    if (part.some(({ id }) => frozen.has(id))) return [];
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const data of part) {
      const shape = shapeFromData(data);
      const box = touchable(shape) && selectionBoxOf(shape, 1);
      if (!box) continue;
      for (const corner of cornersOf(box, 0)) {
        min = Math.min(min, corner[axis]);
        max = Math.max(max, corner[axis]);
      }
    }
    return min <= max ? [{ ids: part.map(({ id }) => id), min, max }] : [];
  });
}

function movesTo(place: number, parts: readonly Part[]): number[] {
  const min = parts.reduce((least, part) => Math.min(least, part.min), Number.POSITIVE_INFINITY);
  const max = parts.reduce((most, part) => Math.max(most, part.max), Number.NEGATIVE_INFINITY);
  return parts.map((part) => min - part.min + (max - min - sizeOf(part)) * place);
}

function movesApart(parts: readonly Part[]): number[] {
  const first = parts.reduce((a, b) => (b.min < a.min ? b : a));
  const others = parts.filter((part) => part !== first);
  const last = others.reduce((a, b) => (b.max > a.max ? b : a));
  const between = others
    .filter((part) => part !== last)
    .sort((a, b) => a.min + a.max - (b.min + b.max));
  const room = between.reduce((left, part) => left - sizeOf(part), last.min - first.max);
  const gap = room / (between.length + 1);
  const moves = new Map<Part, number>();
  let end = first.max;
  for (const part of between) {
    moves.set(part, end + gap - part.min);
    end += gap + sizeOf(part);
  }
  return parts.map((part) => moves.get(part) ?? 0);
}

export function alignShapes(
  drawing: Drawing,
  ids: readonly string[],
  alignment: ShapeAlignment,
): string[] {
  const ROUNDING_ERROR_NOT_A_MOVE = 1e-6;
  checkIds("alignShapes", ids);
  if (!Object.hasOwn(ALIGNMENTS, alignment)) {
    throw new TypeError(`alignShapes: pass one of ${Object.keys(ALIGNMENTS).join(", ")}`);
  }
  if (isDestroyed(drawing)) return [];
  const [axis, place] = ALIGNMENTS[alignment];
  const done = alignIn(drawing, ids, axis, place);
  if (done) return done;
  const parts = partsAlong(axis, drawing, ids);
  if (parts.length < (place === undefined ? 3 : 2)) return [];
  const moves = place === undefined ? movesApart(parts) : movesTo(place, parts);
  return drawing.update(
    parts.flatMap((part, i) => {
      const by = moves[i] ?? 0;
      if (Math.abs(by) < ROUNDING_ERROR_NOT_A_MOVE) return [];
      const transformBy = [1, 0, 0, 1, axis ? 0 : by, axis ? by : 0] as const;
      return part.ids.map((id) => ({ id, transformBy }));
    }),
  );
}
