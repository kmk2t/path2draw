import type { Style } from "./types.ts";

/** A Style with the canvas defaults (such as `lineWidth = 1`) filled in. Both canvas and SVG rendering are built from this. */
export interface ResolvedStyle {
  /** Fills only when `fillStyle` is present */
  fill: { color: string; rule: "nonzero" | "evenodd" } | null;
  /** Strokes only when `strokeStyle` is present */
  stroke: {
    color: string;
    width: number;
    cap: "butt" | "round" | "square";
    join: "bevel" | "round" | "miter";
    miterLimit: number;
    dash: readonly number[];
    dashOffset: number;
  } | null;
  alpha: number;
  /** Only with a `shadowColor`, and not when it is sharp and right behind the shape (the canvas draws none then) */
  shadow: { color: string; blur: number; x: number; y: number } | null;
  blur: number;
}

/**
 * Style → the single definition of how to draw. Follows the canvas defaults (note that they differ from the SVG defaults:
 * `miterLimit` is 10 in canvas and 4 in SVG, so the value is always written out for SVG).
 */
export function resolveStyle(style: Style): ResolvedStyle {
  const { shadowColor: color, shadowBlur = 0, shadowOffsetX: x = 0, shadowOffsetY: y = 0 } = style;
  return {
    fill:
      style.fillStyle === undefined
        ? null
        : { color: style.fillStyle, rule: style.fillRule ?? "nonzero" },
    stroke:
      style.strokeStyle === undefined
        ? null
        : {
            color: style.strokeStyle,
            width: style.lineWidth ?? 1,
            cap: style.lineCap ?? "butt",
            join: style.lineJoin ?? "miter",
            miterLimit: style.miterLimit ?? 10,
            dash: style.lineDash ?? [],
            dashOffset: style.lineDashOffset ?? 0,
          },
    alpha: style.globalAlpha ?? 1,
    shadow:
      color !== undefined && (shadowBlur || x || y) ? { color, blur: shadowBlur, x, y } : null,
    blur: style.blur ?? 0,
  };
}
