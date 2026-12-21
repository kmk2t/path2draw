import { formatNumber } from "./commands.ts";
import { exportBox } from "./drawn-bounds.ts";
import { IDENTITY } from "./matrix.ts";
import { sortedShapes } from "./patch.ts";
import { strokeToPathData } from "./stroke.ts";
import { resolveStyle } from "./style.ts";
import type { Scene, Shape } from "./types.ts";

/** What `toSVG` takes. */
export interface RenderToSVGOptions {
  /** Number of decimal places for numbers (width, transform, stroke width, etc.) (0 to 20, default 6). `d` is written as is, without rounding */
  precision?: number;
}

/** Escapes a string for use in an attribute value or text. */
export function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** The `d` of a shape (for a stroke, built from the point list). */
export function shapeD(shape: Shape): string {
  return shape.type === "path" ? shape.d : strokeToPathData(shape);
}

/**
 * Renders `scene` to an SVG string (no DOM needed; within the SVG 1.1 feature set). The result is meant to look the same as canvas (`drawScene`):
 * - `globalAlpha` becomes `fill-opacity` / `stroke-opacity` (canvas applies it to fill and stroke separately; `opacity` would change how overlaps look)
 * - Stroke values are always written out (the default `miterLimit` is 10 in canvas and 4 in SVG)
 */
export function renderToSVG(scene: Scene, options: RenderToSVGOptions = {}): string {
  const precision = options.precision ?? 6;
  if (!Number.isInteger(precision) || precision < 0 || precision > 20) {
    throw new RangeError("precision must be an integer from 0 to 20");
  }
  const n = (v: number): string => {
    if (!Number.isFinite(v)) throw new RangeError(`non-finite number: ${v}`);
    return formatNumber(v, precision);
  };
  const box = exportBox(scene);
  const w = n(box.width);
  const h = n(box.height);
  const at = box.x || box.y ? ` x="${n(box.x)}" y="${n(box.y)}"` : "";
  let body = "";
  if (scene.background !== undefined) {
    body += `<rect${at} width="${w}" height="${h}" fill="${escapeXml(scene.background)}"/>`;
  }
  for (const shape of sortedShapes(scene)) {
    const { fill, stroke, alpha } = resolveStyle(shape.style);
    if ((!fill && !stroke) || shape.hidden) continue;
    let attrs = `d="${escapeXml(shapeD(shape))}"`;
    if (shape.transform?.some((v, i) => v !== IDENTITY[i])) {
      attrs += ` transform="matrix(${shape.transform.map(n).join(" ")})"`;
    }
    if (fill) {
      attrs += ` fill="${escapeXml(fill.color)}" fill-rule="${fill.rule}"`;
      if (alpha !== 1) attrs += ` fill-opacity="${n(alpha)}"`;
    } else {
      attrs += ' fill="none"';
    }
    if (stroke) {
      attrs += ` stroke="${escapeXml(stroke.color)}" stroke-width="${n(stroke.width)}"`;
      attrs += ` stroke-linecap="${stroke.cap}" stroke-linejoin="${stroke.join}"`;
      attrs += ` stroke-miterlimit="${n(stroke.miterLimit)}"`;
      if (stroke.dash.length > 0) {
        attrs += ` stroke-dasharray="${stroke.dash.map(n).join(" ")}"`;
        if (stroke.dashOffset !== 0) attrs += ` stroke-dashoffset="${n(stroke.dashOffset)}"`;
      }
      if (alpha !== 1) attrs += ` stroke-opacity="${n(alpha)}"`;
    }
    body += `<path ${attrs}/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${n(box.x)} ${n(box.y)} ${w} ${h}">${body}</svg>`;
}
