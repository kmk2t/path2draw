import { newShapeId } from "../core/id.ts";
import type { Patch } from "../core/types.ts";
import type { ShapeToolOptions } from "../publicInterface.ts";
import type { PathMaker } from "./points.ts";
import {
  checkOptionalColor,
  checkOptionalFillColor,
  checkOptionalNonNegative,
  checkOptionalPositive,
  defineTool,
  fillStyleOf,
  lineStyleOf,
  type Tool,
  type ToolFunction,
} from "./tool.ts";

export type { ShapeToolOptions };

/** Writes the path data of a shape whose box has the two points as opposite corners. */
type Corners = (x0: number, y0: number, x1: number, y1: number, paths: PathMaker) => string;

/** A drag this round or rounder (short side ÷ long side) snaps to a circle. */
export const ROUND = 0.92;

/**
 * The drag of a shape: the press point and the release point are opposite corners of its box.
 * The draft follows the pointer and the release writes one shape. With Shift held, the box is a
 * square (the longer side, in the direction of the drag). With `snap`, a box that is almost a
 * square becomes one.
 */
export function dragShape(options: ShapeToolOptions, shape: Corners, snap = false): Tool {
  checkOptionalColor("shapeTool", "strokeStyle", options.strokeStyle);
  checkOptionalFillColor("shapeTool", "fillStyle", options.fillStyle);
  checkOptionalPositive("shapeTool", "lineWidth", options.lineWidth);
  checkOptionalNonNegative("shapeTool", "minSize", options.minSize);
  const minSize = options.minSize ?? 2;
  const fn: ToolFunction = (first, env) => {
    const { store, setDraft } = env;
    const { strokeStyle, lineWidth } = lineStyleOf(options, env);
    const fillStyle = fillStyleOf(options, env);
    const x0 = first.x;
    const y0 = first.y;
    const id = newShapeId();

    const corner = (x: number, y: number, shift: boolean): [number, number] => {
      const dx = x - x0;
      const dy = y - y0;
      const wide = Math.abs(dx);
      const tall = Math.abs(dy);
      const long = Math.max(wide, tall);
      const square = shift || (snap && long > 0 && Math.min(wide, tall) / long >= ROUND);
      return square ? [x0 + (dx < 0 ? -long : long), y0 + (dy < 0 ? -long : long)] : [x, y];
    };

    const put = (x1: number, y1: number): Patch => ({
      op: "put",
      shape: {
        type: "path",
        id,
        z: env.topZ(),
        d: shape(x0, y0, x1, y1, env.paths),
        style: {
          strokeStyle,
          lineWidth,
          lineJoin: "round",
          ...(fillStyle !== null ? { fillStyle } : {}),
        },
      },
    });

    const tooSmall = (x1: number, y1: number): boolean =>
      Math.abs(x1 - x0) < minSize && Math.abs(y1 - y0) < minSize;

    return {
      move(samples) {
        const last = samples.at(-1);
        if (!last) return;
        const [x, y] = corner(last.x, last.y, last.event.shiftKey === true);
        setDraft(tooSmall(x, y) ? [] : [put(x, y)]);
      },
      end(sample) {
        setDraft([]);
        const [x, y] = corner(sample.x, sample.y, sample.event.shiftKey === true);
        if (tooSmall(x, y)) return;
        const step = store.beginStep();
        store.apply(put(x, y));
        step.commit();
      },
      cancel() {
        setDraft([]);
      },
    };
  };
  return defineTool(fn);
}

/** The corner radius of `roundRectTool`, as a share of the shorter side. */
const CORNER = 0.2;

/**
 * Adds a rectangle with rounded corners that fits the box with the press point and the release
 * point as opposite corners. It is written as a closed path of four lines and four `A` arcs, the
 * same call as `Path2D.roundRect`:
 * `M22 20L98 20A12 12 0 0 1 110 32L110 68A12 12 0 0 1 98 80L22 80A12 12 0 0 1 10 68L10 32A12 12 0 0 1 22 20Z`.
 * The corners are 20% of the shorter side. Hold Shift for a square.
 */
export function roundRectTool(options: ShapeToolOptions = {}): Tool {
  return dragShape(options, (x0, y0, x1, y1, paths) =>
    paths.roundRect(x0, y0, x1, y1, Math.min(Math.abs(x1 - x0), Math.abs(y1 - y0)) * CORNER),
  );
}

/**
 * Adds an ellipse that fits the box with the press point and the release point as opposite
 * corners. It is written as a closed path of two `A` arcs, with no calculation of its own:
 * `M110 50A50 30 0 0 1 10 50A50 30 0 0 1 110 50Z`.
 * Hold Shift for a circle. A box that is almost square (the short side is at least 92% of the long
 * side) also becomes a circle.
 */
export function ellipseTool(options: ShapeToolOptions = {}): Tool {
  return dragShape(options, (x0, y0, x1, y1, paths) => paths.ellipse(x0, y0, x1, y1), true);
}
