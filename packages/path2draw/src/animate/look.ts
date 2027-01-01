import { formatNumber } from "../core/commands.ts";
import { resolveStyle } from "../core/style.ts";
import { type Rgba, rgbaOf } from "../core/theme.ts";
import type { Shape, ShapeMotion, Style } from "../core/types.ts";
import type { Change } from "./frames.ts";
import { n } from "./lines.ts";

/** The morph of a group as the motion of its lower shape. */
export type MorphInPlace = Extract<ShapeMotion, { readonly type: "morph" }> & {
  /** The style of the other form. Without it only the form changes */
  readonly style?: Style;
  /** The id of the group that has the morph */
  readonly group?: string;
};

interface Look {
  /** Red, green, blue and opacity, each from 0 to 1. The opacity is that of the color and of the shape together */
  readonly fill: Rgba | undefined;
  readonly stroke: Rgba | undefined;
  readonly width: number;
}

/** The colors and the line of a shape, and of the form it turns into: each has the paints of both. */
export interface Looks {
  readonly from: Look;
  readonly to: Look;
}

const BYTE = 255;

let pixel: CanvasRenderingContext2D | null | undefined;

/** The color that a canvas paints with: of every CSS color, also those that `rgbaOf` does not read. */
function paintedWith(css: string): Rgba {
  if (pixel === undefined) {
    pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  }
  if (!pixel) return [0, 0, 0, 1];
  pixel.clearRect(0, 0, 1, 1);
  // A color that the browser does not know leaves this one, as on a drawing
  pixel.fillStyle = "#000";
  pixel.fillStyle = css;
  pixel.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0, alpha = 0] = pixel.getImageData(0, 0, 1, 1).data;
  return [red / BYTE, green / BYTE, blue / BYTE, alpha / BYTE];
}

type Recolor = (css: string) => string;

function lookOf(style: Style, recolor: Recolor): Look {
  const { fill, stroke, alpha } = resolveStyle(style);
  const paint = (css: string): Rgba => {
    const color = recolor(css);
    const [red, green, blue, opacity] = rgbaOf(color) ?? paintedWith(color);
    return [red, green, blue, opacity * alpha];
  };
  return {
    fill: fill ? paint(fill.color) : undefined,
    stroke: stroke ? paint(stroke.color) : undefined,
    width: stroke ? stroke.width : 0,
  };
}

/** A fill that only the other form has comes into sight, and a line that only it has grows from no width. */
function withThoseOf(look: Look, { fill, stroke }: Look): Look {
  const unseen: Rgba | undefined = fill && [fill[0], fill[1], fill[2], 0];
  return { ...look, fill: look.fill ?? unseen, stroke: look.stroke ?? stroke };
}

/** `undefined` for a shape that keeps its colors and its line. `recolor` changes each color before the two are mixed. */
export function looksOf(shape: Shape, recolor: Recolor = (css) => css): Looks | undefined {
  if (shape.type !== "path" || shape.motion?.type !== "morph") return undefined;
  const { style } = shape.motion as MorphInPlace;
  if (!style) return undefined;
  const [from, to] = [lookOf(shape.style, recolor), lookOf(style, recolor)];
  return { from: withThoseOf(from, to), to: withThoseOf(to, from) };
}

const between = (from: number, to: number, share: number): number => from + (to - from) * share;

const rgbOf = (color: readonly number[]): string =>
  `rgb(${color
    .slice(0, 3)
    .map((value) => Math.round(value * BYTE))
    .join(",")})`;

/** The style of a shape when it has come this far (0 to 1) to its other form. */
export function styleBetween(style: Style, { from, to }: Looks, share: number): Style {
  const { fillStyle: _fill, strokeStyle: _stroke, lineWidth: _width, ...rest } = style;
  const mixed = (a: Rgba | undefined, b: Rgba | undefined): string | undefined => {
    if (!a || !b) return undefined;
    const now = a.map((value, i) => between(value, b[i] as number, share));
    return rgbOf(now).replace(/^rgb(.*)\)$/, `rgba$1,${n(now[3] as number)})`);
  };
  const width = between(from.width, to.width, share);
  const fillStyle = mixed(from.fill, to.fill);
  const strokeStyle = width > 0 ? mixed(from.stroke, to.stroke) : undefined;
  return {
    ...rest,
    // It is in the colors
    globalAlpha: 1,
    ...(fillStyle && { fillStyle }),
    ...(strokeStyle && { strokeStyle, lineWidth: width }),
  };
}

const isSame = (a: readonly number[], b: readonly number[]): boolean =>
  a.every((value, i) => value === b[i]);

/**
 * What changes of the attributes of the shape, with their values at rest. The colors are written
 * without their opacity, which has an attribute of its own.
 */
export function lookChanges({ from, to }: Looks): {
  readonly atRest: Readonly<Record<string, string>>;
  readonly changes: readonly Change[];
} {
  const atRest: Record<string, string> = {};
  const changes: Change[] = [];
  const change = (
    attribute: "fill" | "stroke" | "fill-opacity" | "stroke-opacity" | "stroke-width",
    one: readonly number[],
    other: readonly number[],
    write: (value: readonly number[]) => string,
  ) => {
    atRest[attribute] = write(one);
    if (isSame(one, other)) return;
    const stops = [
      { at: 0, value: other },
      { at: 1, value: one },
    ];
    changes.push({ attribute, stops, write });
  };
  const number = ([value = 0]: readonly number[]) => formatNumber(value, 6);
  for (const paint of ["fill", "stroke"] as const) {
    const [one, other] = [from[paint], to[paint]];
    if (!one || !other) continue;
    change(paint, one.slice(0, 3), other.slice(0, 3), rgbOf);
    change(`${paint}-opacity`, one.slice(3), other.slice(3), number);
  }
  if (from.stroke) change("stroke-width", [from.width], [to.width], number);
  return { atRest, changes };
}
