/** A shape ID. A string that never collides (created with `newShapeId()`). */
export type ShapeId = string;

import type { ShapeFilter, ShapeMotion } from "../publicInterface.ts";
import type { Matrix } from "./matrix.ts";

/** Same layout as DOMMatrix2DInit (a, b, c, d, e, f). Defined in matrix.ts (L2). */
export type { Matrix, ShapeFilter, ShapeMotion };

/** Appearance, named after the properties of CanvasRenderingContext2D. */
export interface Style {
  fillStyle?: string;
  fillRule?: "nonzero" | "evenodd";
  strokeStyle?: string;
  lineWidth?: number;
  lineCap?: "butt" | "round" | "square";
  lineJoin?: "bevel" | "round" | "miter";
  miterLimit?: number;
  lineDash?: readonly number[];
  lineDashOffset?: number;
  globalAlpha?: number;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  blur?: number;
}

export interface ShapeBase {
  id: ShapeId;
  /** Fractional index for ordering. Smaller is lower (drawn earlier). */
  z: string;
  transform?: Matrix;
  style: Style;
  /** Not drawn, not exported, not hit. Written only when `true` */
  hidden?: true;
  /** Drawn and exported, but not hit. Written only when `true` */
  locked?: true;
}

export interface ShapeText {
  value: string;
  size: number;
  family: "sans-serif" | "serif" | "monospace";
}

export interface ShapeImage {
  src: string;
  width: number;
  height: number;
  grayscale?: number;
  sepia?: number;
  brightness?: number;
  contrast?: number;
}

/** The source of truth is SVG path data (`d`). */
export interface PathShape extends ShapeBase {
  type: "path";
  d: string;
  text?: ShapeText;
  image?: ShapeImage;
  /** The ids of its groups, from the outermost in. Never empty */
  groups?: readonly string[];
  motion?: ShapeMotion;
  groupMotions?: Readonly<Record<string, ShapeMotion>>;
  /** Never empty */
  filter?: readonly ShapeFilter[];
  groupFilters?: Readonly<Record<string, readonly ShapeFilter[]>>;
}

/** Freehand. A flat array of x, y values. Converted to `d` with `strokeToPathData` when drawn. */
export interface StrokeShape extends ShapeBase {
  type: "stroke";
  points: number[];
  /** Pressure per point. When present, there are `points.length / 2` values. */
  pressures?: number[];
  groups?: undefined;
}

export type Shape = PathShape | StrokeShape;

export interface Scene {
  schema: 1 | 2;
  /** `Infinity` (and `height` too) for an infinite canvas */
  width: number;
  height: number;
  /** A CSS color */
  background?: string;
  /** Keys are the same as the shape `id`. Order is by `z` (use `sortedShapes`). */
  shapes: Record<ShapeId, Shape>;
}

/** A scene as it is saved: an infinite canvas has `infinite: true` and no size. */
export type SceneData = Omit<Scene, "width" | "height"> &
  ({ width: number; height: number } | { infinite: true });

/** Attributes that `update` can change. `null` removes that attribute (only for `transform`, `pressures`, `hidden` and `locked`). */
export interface ShapeProps {
  z?: string;
  transform?: Matrix | null;
  style?: Style;
  d?: string;
  points?: number[];
  pressures?: number[] | null;
  hidden?: true | null;
  locked?: true | null;
  text?: ShapeText;
  image?: ShapeImage;
}

export type Patch =
  | { op: "put"; shape: Shape }
  | { op: "update"; id: ShapeId; props: ShapeProps }
  | { op: "delete"; id: ShapeId };
