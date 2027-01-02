import type { Patch, Shape, ShapeId } from "../core/types.ts";
import { cornersOf, type Point, type SelectionBox } from "./frame.ts";
import type { ToolEnv } from "./tool.ts";

/** A handle of the frame: the place of its corner, clockwise from the top left one, or this */
export const ROTATE = 4;

export const HANDLE_SIZE_CSS_PX = 8;
const HANDLES_GO_OUTSIDE_A_SHAPE_SMALLER_THAN_CSS_PX = 24;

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
