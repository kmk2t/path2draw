import type { Drawing, ShapeAlignment } from "../publicInterface.ts";
import { checkIds } from "./attach.ts";
import { alignIn } from "./internals.ts";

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

export function alignShapes(
  drawing: Drawing,
  ids: readonly string[],
  alignment: ShapeAlignment,
): string[] {
  checkIds("alignShapes", ids);
  if (!Object.hasOwn(ALIGNMENTS, alignment)) {
    throw new TypeError(`alignShapes: pass one of ${Object.keys(ALIGNMENTS).join(", ")}`);
  }
  return alignIn(drawing, ids, ...ALIGNMENTS[alignment]);
}
