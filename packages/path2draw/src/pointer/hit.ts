import { shapePath } from "../canvas/draw.ts";
import { strokeReach } from "../core/drawn-bounds.ts";
import { imageOf } from "../core/image.ts";
import { IDENTITY, invert, scaleOf } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import { pathBox } from "../core/path-box.ts";
import { type ResolvedStyle, resolveStyle } from "../core/style.ts";
import type { Matrix, Scene, Shape } from "../core/types.ts";

export type HitSurface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface HitTesterOptions {
  /** Storage for each shape's Path2D. If omitted, one is created internally (passing the same one as `drawScene` lets it be reused) */
  cache?: { get(shape: Shape): Path2D | undefined; set(shape: Shape, path: Path2D): unknown };
  /** Whether `pick` and `pickIn` may return the shape. The default is {@link touchable} */
  touchable?: (shape: Shape) => boolean;
  /** The shape as the canvas shows it now, when that is not as the scene has it: it is moving */
  seen?: (shape: Shape) => Shape | undefined;
}

/** Whether a point hits the fill or the line of a shape that is near it */
export type OutlineTest = (shape: Shape, x: number, y: number, tolerance: number) => boolean;

export interface HitTester {
  /** Whether (x, y) (logical coordinates) hits the shape. `tolerance` is the width added to each side of the shape's appearance (the distance on one side) */
  test(shape: Shape, x: number, y: number, tolerance?: number): boolean;
  /** Of the shapes that are hit, the topmost (largest `z`) one. Hidden and locked shapes are skipped */
  pick(scene: Scene, x: number, y: number, tolerance?: number): Shape | undefined;
  /** As `pick`, in shapes ordered from bottom to top */
  pickIn(ordered: readonly Shape[], x: number, y: number, tolerance?: number): Shape | undefined;
}

interface LocalBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function localBox(shape: Shape): LocalBox | null {
  if (shape.type === "stroke") {
    const p = shape.points;
    if (p.length < 2) return null;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i + 1 < p.length; i += 2) {
      const x = p[i] as number;
      const y = p[i + 1] as number;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { minX, minY, maxX, maxY };
  }
  const b = pathBox(shape);
  if (!b) return null;
  return { minX: b.x, minY: b.y, maxX: b.x + b.width, maxY: b.y + b.height };
}

export const touchable = (shape: Shape): boolean => !shape.hidden && !shape.locked;

/**
 * Whether a tool may change the shape now: `env.touchable` under `draw` (which also leaves out the
 * frozen shapes), {@link touchable} for a tool that is called without it.
 */
export const touchableFor = (
  env: { touchable?(shape: Shape): boolean },
  shape: Shape | undefined,
): shape is Shape => !!shape && (env.touchable ?? touchable)(shape);

const CHUNK = 2;

/** Boxes (minX, minY, maxX, maxY, flattened) for the point list divided into runs of `CHUNK` points. */
function chunkBoxes(p: readonly number[]): Float64Array {
  const n = Math.floor(p.length / 2);
  const out = new Float64Array(Math.ceil(n / CHUNK) * 4);
  for (let k = 0; k * CHUNK < n; k++) {
    // Include the neighboring points too (control points of curves are built from adjacent points)
    const from = Math.max(0, k * CHUNK - 1);
    const to = Math.min(n - 1, (k + 1) * CHUNK);
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let seg = 0;
    for (let i = from; i <= to; i++) {
      const x = p[i * 2] as number;
      const y = p[i * 2 + 1] as number;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (i > from) {
        seg = Math.max(seg, Math.hypot(x - (p[i * 2 - 2] as number), y - (p[i * 2 - 1] as number)));
      }
    }
    // Control points extend in proportion to the difference from the adjacent point, so widen by the longest segment
    out.set([minX - seg, minY - seg, maxX + seg, maxY + seg], k * 4);
  }
  return out;
}

/** Computed once per shape and reused. Assumes shapes are not mutated (a change means a new object). */
interface Prepared {
  fill: ResolvedStyle["fill"];
  stroke: ResolvedStyle["stroke"];
  matrix: Matrix;
  drawingUnitsPerShapeUnit: number;
  /** The inverse matrix (null when `transform` is degenerate; in that case no coarse filtering is done) */
  inverse: Matrix | null;
  box: LocalBox | null;
  /** The amount for stroke width, caps and joins (excluding `tolerance`) */
  reach: number;
  /** For a shape made only of a freehand line, the box for each run of points */
  chunks: Float64Array | null;
}

const IMAGE_FILL: NonNullable<ResolvedStyle["fill"]> = { color: "#000", rule: "nonzero" };

function prepare(shape: Shape): Prepared {
  const resolved = resolveStyle(shape.style);
  const image = imageOf(shape);
  const fill = image ? IMAGE_FILL : resolved.fill;
  const stroke = image ? null : resolved.stroke;
  const matrix = shape.transform ?? IDENTITY;
  return {
    fill,
    stroke,
    matrix,
    drawingUnitsPerShapeUnit: scaleOf(matrix),
    inverse: invert(matrix),
    box: fill || stroke ? localBox(shape) : null,
    reach: stroke ? strokeReach(stroke) : 0,
    chunks:
      shape.type === "stroke" && stroke && !fill && shape.points.length >= 2
        ? chunkBoxes(shape.points)
        : null,
  };
}

/**
 * Hit-tests with the standard `isPointInPath` / `isPointInStroke`.
 * Pass a ctx separate from the one used for the screen (it calls `save` / `restore` each time, so the state is unchanged).
 * Or pass a function that tells it without a canvas.
 */
export function createHitTester(
  ctx: HitSurface | OutlineTest,
  options: HitTesterOptions = {},
): HitTester {
  const { cache, touchable: picks = touchable, seen = (shape) => shape } = options;
  const paths = cache ?? new WeakMap<Shape, Path2D>();
  const prepared = new WeakMap<Shape, Prepared>();

  function pathOf(shape: Shape): Path2D {
    let path = paths.get(shape);
    if (!path) {
      path = shapePath(shape);
      paths.set(shape, path);
    }
    return path;
  }

  /**
   * Whether it falls inside the bounding box (with `transform`, stroke width and `tolerance` added). This is for coarse filtering, so it is generous.
   * For a long freehand line, the overall box is wide and does not reject here, so the per-run boxes are checked too.
   */
  function mayHit(p: Prepared, x: number, y: number, tolerance: number): boolean {
    const { box, inverse } = p;
    if (!box) return false;
    if (!inverse) return true;
    const [a, b, c, d, e, f] = inverse;
    const lx = a * x + c * y + e;
    const ly = b * x + d * y + f;
    const reach = p.reach + tolerance / p.drawingUnitsPerShapeUnit;
    if (
      lx < box.minX - reach ||
      lx > box.maxX + reach ||
      ly < box.minY - reach ||
      ly > box.maxY + reach
    ) {
      return false;
    }
    const { chunks } = p;
    if (!chunks) return true;
    for (let i = 0; i < chunks.length; i += 4) {
      if (
        lx >= (chunks[i] as number) - reach &&
        lx <= (chunks[i + 2] as number) + reach &&
        ly >= (chunks[i + 1] as number) - reach &&
        ly <= (chunks[i + 3] as number) + reach
      ) {
        return true;
      }
    }
    return false;
  }

  function test(asInTheScene: Shape, x: number, y: number, tolerance = 0): boolean {
    const shape = seen(asInTheScene);
    if (!shape) return false;
    let p = prepared.get(shape);
    if (!p) {
      p = prepare(shape);
      prepared.set(shape, p);
    }
    const { fill, stroke } = p;
    if (!fill && !stroke) return false;
    if (!mayHit(p, x, y, tolerance)) return false;
    if (typeof ctx === "function") return ctx(shape, x, y, tolerance);
    const path = pathOf(shape);
    const reach = tolerance / p.drawingUnitsPerShapeUnit;
    ctx.save();
    try {
      ctx.setTransform(...p.matrix);
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
      if (stroke) {
        ctx.lineWidth = stroke.width + reach * 2;
        ctx.lineCap = stroke.cap;
        ctx.lineJoin = stroke.join;
        ctx.miterLimit = stroke.miterLimit;
        if (ctx.isPointInStroke(path, x, y)) return true;
      }
      if (fill) {
        if (ctx.isPointInPath(path, x, y, fill.rule)) return true;
        if (tolerance > 0) {
          ctx.lineWidth = reach * 2;
          ctx.lineCap = "butt";
          ctx.lineJoin = "round";
          if (ctx.isPointInStroke(path, x, y)) return true;
        }
      }
      return false;
    } finally {
      ctx.restore();
    }
  }

  function pickIn(
    ordered: readonly Shape[],
    x: number,
    y: number,
    tolerance = 0,
  ): Shape | undefined {
    for (let i = ordered.length - 1; i >= 0; i--) {
      const shape = ordered[i] as Shape;
      if (picks(shape) && test(shape, x, y, tolerance)) return shape;
    }
    return undefined;
  }

  function pick(scene: Scene, x: number, y: number, tolerance = 0): Shape | undefined {
    return pickIn(sortedShapes(scene), x, y, tolerance);
  }

  return { test, pick, pickIn };
}
