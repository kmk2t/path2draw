import type { Shape, ShapeProps } from "../core/types.ts";
import type { Handles, PathMaker } from "../pointer/points.ts";
import type { DrawingModule } from "./module.ts";

const MOVE = 0;
const MOVE_CONTROLS = 1;
const BEND = 2;
const REMOVE = 3;
const ADD = 4;

const LINES = 0;
const CLOSED_LINES = 1;
const PEN = 2;
const ELLIPSE = 3;
const ROUND_RECT = 4;

const CLOSED = 2;

/** The path data that the module works out */
export function pathsIn(module: DrawingModule): PathMaker {
  const wasm = module.exports;
  const pathOf = (kind: number, points: readonly number[], by = 0, pixel = 1): string => {
    wasm.path_of(
      module.send((to) => to.numbers(points)),
      kind,
      by,
      pixel,
    );
    return module.answer().text();
  };

  const handlesOf = (shape: Shape, unitsPerCssPx: number): Handles | null => {
    const send = () => module.send((to) => to.object(shape));
    if (!wasm.points_of(send(), unitsPerCssPx)) return null;
    const reshaped = (how: number, at: number, a = 0, b = 0, c = 0, d = 0): ShapeProps => {
      wasm.reshape(send(), unitsPerCssPx, how, at, a, b, c, d);
      return { d: module.answer().text() };
    };
    const from = module.answer();
    const spots = from.numbers();
    const [edgeFrom, radiusAt, line] = [from.count() - 1, from.count() - 1, from.count()];
    const segments = Array.from({ length: from.count() }, () => ({
      from: from.count(),
      to: from.count(),
      curved: from.count() !== 0,
      cubic: Array.from({ length: 8 }, () => from.number()),
    }));
    const move = (handle: number, dx: number, dy: number) => reshaped(MOVE, handle, dx, dy);
    if (edgeFrom >= 0) return { spots, move, edgeFrom, ...(radiusAt >= 0 && { radiusAt }) };
    return {
      spots,
      move,
      curve: {
        segments,
        moveControls: (segment, moves) => reshaped(MOVE_CONTROLS, segment, ...moves),
        bend: (segment, t) => (dx, dy) => reshaped(BEND, segment, dx, dy, t),
      },
      ...(line && {
        addRemove: {
          closed: line === CLOSED,
          remove: (handle: number) => reshaped(REMOVE, handle),
          add: (segment: number, t: number) => reshaped(ADD, segment, 0, 0, t),
        },
      }),
    };
  };

  return {
    handlesOf,
    nearest(cubics, x, y) {
      const at = wasm.nearest(
        module.send((to) => to.numbers(cubics.flat())),
        x,
        y,
      );
      const from = module.answer();
      return { at: at - 1, t: from.number(), away: from.number() };
    },
    lines: (points, isClosed) => pathOf(isClosed ? CLOSED_LINES : LINES, points),
    pointsOf(d) {
      wasm.points_of_line(module.send((to) => to.text(d)));
      return module.answer().numbers();
    },
    fitted: (points, lineWidth, pixel) => pathOf(PEN, points, lineWidth, pixel),
    ellipse: (...corners) => pathOf(ELLIPSE, corners),
    roundRect: (x0, y0, x1, y1, radius) => pathOf(ROUND_RECT, [x0, y0, x1, y1], radius),
  };
}
