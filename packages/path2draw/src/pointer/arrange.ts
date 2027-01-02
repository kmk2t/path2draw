import { groupsOf, levelAround, levelsOf, partsOf } from "../core/groups.ts";
import { applyToPoint, IDENTITY, type Matrix, multiply } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import type { Patch, Scene, Shape, ShapeId } from "../core/types.ts";
import {
  cornersOf,
  frameContains,
  type Point,
  rotateHandleOf,
  type SelectionBox,
  scaledAround,
  selectedShapesIn,
  selectionBoxOfShapes,
  shapeIn,
  smallestFactor,
  stillAsPressed,
  thoseAlong,
} from "./frame.ts";
import { touchable, touchableFor } from "./hit.ts";
import { curveBounds } from "./shape-d.ts";
import type { ToolEnv } from "./tool.ts";

/** A handle of the frame: the place of its corner, clockwise from the top left one, or this */
export const ROTATE = 4;

export const HANDLE_SIZE_CSS_PX = 8;
const HANDLES_GO_OUTSIDE_A_SHAPE_SMALLER_THAN_CSS_PX = 24;
const SHIFT_TURNS_BY = Math.PI / 12;

export interface Handles {
  readonly resize: boolean;
  readonly rotate: boolean;
}

export interface XY {
  readonly x: number;
  readonly y: number;
}

/** The boxes around what is selected */
export interface Frames {
  /** With the handles */
  readonly all: SelectionBox | null;
  /** Of the group that the selection is a part of */
  readonly around: SelectionBox | null;
  /** Of each group and each shape beside them, while the selection has several */
  readonly parts: readonly SelectionBox[];
}

/** A drag that gives shapes another transform. It gives patches */
export interface Arranging {
  /** The hidden and locked shapes that go along with the others, for `setDraft` */
  readonly along: readonly ShapeId[];
  /** The frame around several shapes, turned as they are */
  readonly turned?: SelectionBox | undefined;
  /** What to show. Of a pinch `x` is the factor. `snaps`: it turns in steps */
  to(x: number, y: number, snaps: boolean): Parameters<ToolEnv["setDraft"]>[0];
  /** What to write, without what someone else changed since the press */
  end(x: number, y: number, snaps: boolean): readonly Patch[];
  cancel(): void;
}

/** What is worked out about the selected shapes */
export interface Arranger {
  grabbed(at: XY, range: number, unitsPerCssPx: number, has: Handles): number | undefined;
  /** What a press selects, and one level further in for the second of two presses */
  pressed(
    at: XY,
    tolerance: number,
    isSecond: boolean,
  ): { readonly whole?: readonly ShapeId[]; readonly further?: readonly ShapeId[] };
  /** The shapes that can be selected whose box touches the box between two points, with their groups */
  touchedBy(a: XY, b: XY): readonly ShapeId[];
  /** Without a handle it moves the shapes */
  drag(
    ids: readonly ShapeId[],
    first: XY,
    unitsPerCssPx: number,
    handle?: number,
  ): Arranging | undefined;
  /** With two fingers, which are both in the frame */
  pinch(
    ids: readonly ShapeId[],
    fingers: readonly [XY, XY],
    unitsPerCssPx: number,
  ): Arranging | undefined;
}

export const idsOf = (shapes: readonly Shape[]): ShapeId[] => shapes.map((shape) => shape.id);

export function framesIn(scene: Scene, shapes: readonly Shape[], unitsPerCssPx: number): Frames {
  const boxOf = (some: readonly Shape[]) => selectionBoxOfShapes(some, unitsPerCssPx);
  const [first] = shapes;
  if (!first) return { all: null, around: null, parts: [] };
  const groups = groupsOf(sortedShapes(scene));
  const levels = levelsOf(groups, first);
  const around = levels[levelAround(levels, shapes)];
  const parts = partsOf(groups, shapes);
  return {
    all: boxOf(shapes),
    around: around ? boxOf(around) : null,
    parts: parts.length < 2 ? [] : parts.flatMap((part) => boxOf(part) ?? []),
  };
}

/** The centers of the handles at the corners. `outside`: the frame is too small for them */
export function cornerHandlesOf(
  box: SelectionBox,
  unitsPerCssPx: number,
): { centers: Point[]; outside: boolean } {
  const frame = cornersOf(box, box.gap);
  const shorterSideInCssPx =
    (Math.min(box.maxX - box.minX, box.maxY - box.minY) * box.scale) / unitsPerCssPx;
  const outside = shorterSideInCssPx < HANDLES_GO_OUTSIDE_A_SHAPE_SMALLER_THAN_CSS_PX;
  const [[x0, y0], , [x2, y2]] = frame as [Point, unknown, Point];
  const [cx, cy] = [(x0 + x2) / 2, (y0 + y2) / 2];
  const centers = frame.map(([x, y]): Point => {
    if (!outside) return [x, y];
    const length = Math.hypot(x - cx, y - cy) || 1;
    const away = (HANDLE_SIZE_CSS_PX * unitsPerCssPx) / length;
    return [x + (x - cx) * away, y + (y - cy) * away];
  });
  return { centers, outside };
}

type ArrangerEnv = Pick<
  ToolEnv,
  "store" | "hit" | "selected" | "selection" | "touchable" | "held" | "seen"
>;

const shapesOf = ({ store }: ArrangerEnv, ids: readonly ShapeId[]): Shape[] =>
  ids.flatMap((id) => {
    const shape = shapeIn(store.getScene(), id);
    return shape && touchable(shape) ? [shape] : [];
  });

function arranging(
  env: ArrangerEnv,
  shapes: readonly Shape[],
  at: (matrix: Matrix, x: number, y: number, snaps: boolean) => Matrix | null,
  box?: SelectionBox,
): Arranging {
  const hidden = thoseAlong(env.store.getScene(), shapes);
  const all = [...shapes, ...hidden];
  const patches = (x: number, y: number, snaps: boolean): Patch[] =>
    all.flatMap(({ id, transform }) => {
      const next = at(transform ?? IDENTITY, x, y, snaps);
      return next ? [{ op: "update", id, props: { transform: next } }] : [];
    });
  let turned: SelectionBox | undefined;
  return {
    along: idsOf(hidden),
    get turned() {
      return turned;
    },
    to(x, y, snaps) {
      turned = box && { ...box, matrix: at(box.matrix, x, y, snaps) ?? box.matrix };
      return patches(x, y, snaps);
    },
    end: (x, y, snaps) => stillAsPressed(env, all, patches(x, y, snaps)),
    cancel() {},
  };
}

/** `pinch` of the {@link Arranger}, for a page that has no other use for one */
export function pinchIn(
  env: ArrangerEnv,
  ...[ids, [p, q], unitsPerCssPx]: Parameters<Arranger["pinch"]>
): Arranging | undefined {
  const shapes = shapesOf(env, ids);
  const box = selectionBoxOfShapes(shapes, unitsPerCssPx);
  if (!box || !frameContains(box, p.x, p.y) || !frameContains(box, q.x, q.y)) return undefined;
  const [x, y] = [(p.x + q.x) / 2, (p.y + q.y) / 2];
  const smallest = smallestFactor(box, unitsPerCssPx);
  return arranging(env, shapes, (matrix, factor) =>
    scaledAround(matrix, Math.max(smallest, factor), x, y),
  );
}

/** Works it out from the scene, for a drawing that does not do it itself (`env.arranger`) */
export function arrangerIn(env: ArrangerEnv): Arranger {
  const { store, hit } = env;
  /** Whether a press can select the shapes together: nobody else holds one of them */
  const free = (shapes: readonly Shape[]): boolean =>
    shapes.every((shape) => touchableFor(env, shape));
  return {
    grabbed(at, range, unitsPerCssPx, has) {
      const box = selectionBoxOfShapes(selectedShapesIn(store.getScene(), env), unitsPerCssPx);
      if (!box) return undefined;
      const { centers, outside } = cornerHandlesOf(box, unitsPerCssPx);
      if (outside && frameContains(box, at.x, at.y)) return undefined;
      let nearest = range;
      const isNearest = ([x, y]: Point): boolean => {
        const distance = Math.hypot(x - at.x, y - at.y);
        if (distance > nearest) return false;
        nearest = distance;
        return true;
      };
      const corner = has.resize ? centers.map(isNearest).lastIndexOf(true) : -1;
      if (corner >= 0) return corner;
      const turns = has.rotate && isNearest(rotateHandleOf(box, unitsPerCssPx).center);
      return turns ? ROTATE : undefined;
    },
    pressed(at, tolerance, isSecond) {
      const scene = store.getScene();
      const picked = hit.pick(scene, at.x, at.y, tolerance);
      const levels = picked ? levelsOf(groupsOf(sortedShapes(scene)), picked) : [];
      const [first, ...inner] = levels.slice(levelAround(levels, selectedShapesIn(scene, env)) + 1);
      const further = isSecond && inner.find(free);
      return {
        ...(first && free(first) && { whole: idsOf(first) }),
        ...(further && { further: idsOf(further) }),
      };
    },
    touchedBy(a, b) {
      const shapes = sortedShapes(store.getScene());
      const groups = groupsOf(shapes);
      const seen = new Set<string>();
      return shapes.flatMap((shape) => {
        const outermost = shape.groups?.[0];
        if (outermost && seen.has(outermost)) return [];
        const shown = env.seen ? env.seen(shape) : shape;
        const box = shown && touchableFor(env, shape) && curveBounds(shown);
        const isTouched =
          box &&
          box.x <= Math.max(a.x, b.x) &&
          box.x + box.width >= Math.min(a.x, b.x) &&
          box.y <= Math.max(a.y, b.y) &&
          box.y + box.height >= Math.min(a.y, b.y);
        if (!isTouched) return [];
        if (outermost) seen.add(outermost);
        const [whole = []] = levelsOf(groups, shape);
        return free(whole) ? idsOf(whole) : [];
      });
    },
    drag(ids, first, unitsPerCssPx, handle) {
      const shapes = shapesOf(env, ids);
      if (handle === undefined) {
        return arranging(env, shapes, ([a, b, c, d, e, f], x, y) => [
          a,
          b,
          c,
          d,
          e + x - first.x,
          f + y - first.y,
        ]);
      }
      const box = selectionBoxOfShapes(shapes, unitsPerCssPx);
      if (!box) return undefined;
      if (handle === ROTATE) {
        return arranging(env, shapes, turning(box, first), shapes.length > 1 ? box : undefined);
      }
      const corners = cornersOf(box, 0);
      const [gx, gy] = corners[handle] as Point;
      const [ax, ay] = corners[(handle + 2) % 4] as Point;
      const [dx, dy] = [gx - ax, gy - ay];
      const lengthSquared = dx * dx + dy * dy;
      if (!lengthSquared) return undefined;
      const [ox, oy] = [first.x - gx, first.y - gy];
      const smallest = smallestFactor(box, unitsPerCssPx);
      return arranging(env, shapes, (matrix, x, y) => {
        const along = ((x - ox - ax) * dx + (y - oy - ay) * dy) / lengthSquared;
        const factor = Math.max(smallest, along);
        return factor === 1 ? null : scaledAround(matrix, factor, ax, ay);
      });
    },
    pinch: (...given) => pinchIn(env, ...given),
  };
}

function turning(box: SelectionBox, first: XY) {
  const { matrix, minX, minY, maxX, maxY } = box;
  const [cx, cy] = applyToPoint(matrix, (minX + maxX) / 2, (minY + maxY) / 2);
  const angleOf = (x: number, y: number): number => Math.atan2(y - cy, x - cx);
  const handleAngle = angleOf(...rotateHandleOf(box, 1).center);
  const pressAngle = angleOf(first.x, first.y);
  return (before: Matrix, x: number, y: number, snaps: boolean): Matrix | null => {
    let angle = angleOf(x, y) - pressAngle;
    if (snaps) {
      angle = Math.round((handleAngle + angle) / SHIFT_TURNS_BY) * SHIFT_TURNS_BY - handleAngle;
    }
    if (!angle) return null;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return multiply(
      [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy],
      before,
    );
  };
}
