import type { Bounds } from "../core/bounds.ts";
import type { Issue } from "../core/result.ts";
import type { Shape, ShapeImage, StrokeShape } from "../core/types.ts";
import { type Reader, readIssues } from "./codec.ts";
import type { DrawingModule } from "./module.ts";
import { withoutDrawing } from "./shared.ts";

/** What is worked out of shapes that need not be those of a drawing. A shape never changes */

/** Without the picture, which is long, and nothing here looks at it */
function sent(shape: Shape): Shape {
  if (shape.type !== "path" || !shape.image) return shape;
  const image: ShapeImage = { ...shape.image, src: "" };
  return { ...shape, image };
}

/** What the module keeps, as a page often asks for the same shapes again: each has its place there */
let kept: {
  readonly module: DrawingModule;
  readonly places: WeakMap<Shape, number>;
  readonly count: number;
  /** Those that the module looks at now */
  readonly shapes: readonly Shape[];
};

/** Forgets those of before once there are this many more than twice the shapes that are asked for */
const MOST_KEPT = 1000;

/** Makes `topmost_at` and `box_around` about these shapes, which are sent only once */
function lookAt(module: DrawingModule, shapes: readonly Shape[]): void {
  const before = kept?.module === module ? kept : undefined;
  if (
    before?.shapes.length === shapes.length &&
    shapes.every((shape, i) => shape === before.shapes[i])
  ) {
    return;
  }
  const isKept = before && before.count <= 2 * shapes.length + MOST_KEPT;
  const places = isKept ? before.places : new WeakMap<Shape, number>();
  let count = isKept ? before.count : 0;
  const more: Shape[] = [];
  for (const shape of shapes) {
    if (places.has(shape)) continue;
    places.set(shape, count++);
    more.push(shape);
  }
  module.exports.look_at(
    module.send((to) => {
      to.byte(isKept ? 0 : 1);
      to.count(more.length);
      for (const shape of more) to.object(sent(shape));
      to.count(shapes.length);
      for (const shape of shapes) to.count(places.get(shape) as number);
    }),
  );
  kept = { module, places, count, shapes: [...shapes] };
}

/** The place of the topmost of the shapes that is hit, and is neither hidden nor locked, or -1 */
export const topmostAt = (
  shapes: readonly Shape[],
  x: number,
  y: number,
  tolerance: number,
): number =>
  withoutDrawing((module) => {
    lookAt(module, shapes);
    return module.exports.topmost_at(x, y, tolerance) - 1;
  });

function readBox(from: Reader): Bounds | null {
  const [x, y, width, height] = [from.number(), from.number(), from.number(), from.number()];
  return Number.isNaN(x) ? null : { x, y, width, height };
}

/** The box that an export of an infinite canvas with these shapes shows */
export const exportBoxOf = (shapes: readonly Shape[]): Bounds =>
  withoutDrawing((module) => {
    lookAt(module, shapes);
    module.exports.box_around();
    return readBox(module.answer()) as Bounds;
  });

function boxesOf(ofWhat: number): (shape: Shape) => Readonly<Bounds> | null {
  const known = new WeakMap<Shape, Bounds | null>();
  return (shape) => {
    let box = known.get(shape);
    if (box === undefined) {
      box = withoutDrawing((module) => {
        module.exports.box_of(
          module.send((to) => to.object(sent(shape))),
          ofWhat,
        );
        return readBox(module.answer());
      });
      known.set(shape, box);
    }
    return box;
  };
}

/** The box of the curve itself, after `transform`. `null` for a path that draws nothing */
export const curveBox: ReturnType<typeof boxesOf> = boxesOf(0);
/** With the width of the line, its ends and its corners */
export const lineBox: ReturnType<typeof boxesOf> = boxesOf(1);
/** With the line, the shadow and the blur */
export const boxWithEffects: ReturnType<typeof boxesOf> = boxesOf(2);

const drawnPaths = new WeakMap<Shape, string>();

/** The path data of a shape as it is drawn: with its `transform`, and 2 decimals */
export function drawnPath(shape: Shape): string {
  let d = drawnPaths.get(shape);
  if (d === undefined) {
    d = withoutDrawing((module) => {
      module.exports.drawn_path(module.send((to) => to.object(sent(shape))));
      return module.answer().text();
    });
    drawnPaths.set(shape, d);
  }
  return d;
}

const LETTERS = ["M", "L", "Q", "C", "A", "Z"] as const;
const COUNTS = [2, 2, 4, 6, 7, 0] as const;

/** A line of the pen as it looks while it is drawn */
export const penLinePath = ({ points }: Pick<StrokeShape, "points">): Path2D =>
  withoutDrawing((module) => {
    module.exports.pen_line(module.send((to) => to.numbers(points)));
    const from = module.answer();
    const path = new Path2D();
    const end = from.count();
    const next = (): number => from.number();
    for (let at = 0; at < end; ) {
      const code = next();
      at += 1 + (COUNTS[code] as number);
      const letter = LETTERS[code];
      if (letter === "M") path.moveTo(next(), next());
      else if (letter === "L") path.lineTo(next(), next());
      else path.bezierCurveTo(next(), next(), next(), next(), next(), next());
    }
    return path;
  });

const PEN = 2;
const SHORT_LINES = 5;

/** The path data of a line of the pen: as it is saved on release, or from point to point */
export const penLineData = (
  { points, style }: Pick<StrokeShape, "points" | "style">,
  isStraight: boolean,
): string =>
  withoutDrawing((module) => {
    const all = points.length === 2 ? [...points, ...points] : points;
    module.exports.path_of(
      module.send((to) => to.numbers(all)),
      isStraight ? SHORT_LINES : PEN,
      style.lineWidth ?? 1,
      1,
    );
    return module.answer().text();
  });

const FAULTS = [
  "",
  "path data must start with M or m",
  "not a command letter: ",
  "A flags must be 0 or 1",
  "a number is required",
  "a number is required after the comma",
] as const;
const NO_LETTER = 2;

export interface PathError {
  /** The character where reading stopped */
  readonly index: number;
  readonly message: string;
}

/** What is wrong with path data, and the box of what it draws up to there */
export const readPath = (
  d: string,
): { readonly error: PathError | null; readonly box: Bounds | null } =>
  withoutDrawing((module) => {
    module.exports.read_path(module.send((to) => to.text(d)));
    const from = module.answer();
    const [code, index] = [from.number(), from.number()];
    const box = readBox(from);
    if (!code) return { error: null, box };
    const message = `${FAULTS[code]}${code === NO_LETTER ? d[index] : ""}`;
    return { error: { index, message }, box };
  });

/** What is wrong with a patch, which need not be one */
export const issuesOfPatch = (patch: unknown): Issue[] =>
  withoutDrawing((module) => {
    module.exports.check_patch(module.send((to) => to.value(patch)));
    return readIssues(module.answer());
  });

/** Whether a value is a shape with this id that can be written */
export const isShape = (shape: unknown, id: string): shape is Shape & { type: "path" } => {
  if (issuesOfPatch({ op: "put", shape }).length) return false;
  const { type, id: own, d, motion } = shape as Shape & { type: "path" };
  const ways = [d, ...(motion?.type === "morph" ? [motion.d ?? ""] : [])];
  return type === "path" && own === id && ways.every((way) => !readPath(way).error);
};
