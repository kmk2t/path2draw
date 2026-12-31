import type { Bounds } from "./bounds.ts";
import { colorMatrices } from "./color-matrices.ts";
import { formatNumber } from "./commands.ts";
import { boundsWithEffects, exportBox } from "./drawn-bounds.ts";
import { groupsOf, pathsOf } from "./groups.ts";
import { imageOf } from "./image.ts";
import { IDENTITY } from "./matrix.ts";
import { sortedShapes } from "./patch.ts";
import { strokeToPathData } from "./stroke.ts";
import { type ResolvedStyle, resolveStyle } from "./style.ts";
import { baselineOf, textLines } from "./text.ts";
import { colorIn, themeOf } from "./theme.ts";
import type { Scene, Shape } from "./types.ts";

/** What `toSVG` takes. */
export interface RenderToSVGOptions {
  /** Number of decimal places for numbers (width, transform, stroke width, etc.) (0 to 20, default 6). `d` is written as is, without rounding */
  precision?: number;
  /** Which background the colors are for; left out, they are as drawn */
  theme?: "light" | "dark" | "auto" | undefined;
  /** `false` leaves the background out */
  background?: boolean | undefined;
}

type Paint = "fill" | "stroke";

const inHex = (c: string): string => `_${c.charCodeAt(0).toString(16)}`;

/**
 * The id of a shape for the ids and the names of the SVG, which are in `url(#…)` and in CSS too,
 * where `escapeXml` is not enough. An id that passed the check of the drawing stays as it is.
 */
export const nameOf = (id: string): string => id.replace(/[^\w-]/g, inHex);

/**
 * Writes the colors of an element as attributes: as drawn, or for the other theme. With `"auto"`
 * the attribute is the color as drawn, for a program that reads no CSS, and a class of the element
 * changes it in the other theme.
 */
function painterFor(theme: RenderToSVGOptions["theme"], drawnFor: "light" | "dark") {
  const other = drawnFor === "light" ? "dark" : "light";
  const rules = new Map<string, string>();
  let classes: string[] = [];
  return {
    paint(attribute: Paint, color: string, isBackground = false): string {
      const changed =
        theme === undefined || theme === drawnFor ? color : colorIn(other, color, isBackground);
      if (theme === "auto" && changed !== color) {
        // Made of the color alone, so that several SVGs in one page can have the same class
        const name = color.replace(/[^\da-z]/gi, inHex);
        const className = `p2d-${other}-${isBackground ? "background" : attribute}-${name}`;
        rules.set(className, `.${className}{${attribute}:${changed}}`);
        classes.push(className);
      }
      return ` ${attribute}="${escapeXml(theme === "auto" ? color : changed)}"`;
    },
    /** The `class` for what `paint` wrote since the last call */
    classAttribute(): string {
      const attribute = classes.length ? ` class="${classes.join(" ")}"` : "";
      classes = [];
      return attribute;
    },
    css: () =>
      rules.size ? `@media (prefers-color-scheme:${other}){${[...rules.values()].join("")}}` : "",
  };
}

export interface SVGMotions {
  readonly css: string;
  readonly box: Bounds;
  ofGroup(path: string): string | undefined;
  of(shape: Shape):
    | {
        readonly around: readonly string[];
        readonly insideTheFilter: readonly string[];
        readonly box: Bounds;
      }
    | undefined;
  /** What shows only a part of the shape: the `<mask>`s, and the attribute for its fill and for its line */
  masksOf(
    shape: Shape,
  ): { readonly markup: string; readonly fill: string; readonly line: string } | undefined;
}

const animated = (animation: string | undefined): string =>
  animation ? `<g style="animation:${animation}">` : "<g>";

const moving = (content: string, animations: readonly string[] = []): string =>
  animations.map(animated).join("") + content + "</g>".repeat(animations.length);

/**
 * Escapes a string for use in an attribute value or text, and leaves out the characters XML 1.0
 * cannot hold (control characters but tab, line feed and carriage return, unpaired surrogates,
 * U+FFFE and U+FFFF), which would make the SVG unreadable.
 */
export function escapeXml(s: string): string {
  return s.replace(NOT_IN_XML, "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: these are the characters to leave out
const NOT_IN_XML = /[\0-\x08\v\f\x0e-\x1f\ud800-\udfff\ufffe\uffff]/gu;

/** The `d` of a shape (for a stroke, built from the point list). */
export function shapeD(shape: Shape): string {
  return shape.type === "path" ? shape.d : strokeToPathData(shape);
}

function effectsOf(
  shape: Shape,
  { shadow, blur }: ResolvedStyle,
  n: (v: number) => string,
  box = boundsWithEffects(shape),
): string {
  const image = imageOf(shape);
  const soften = (deviation: number) =>
    deviation ? `<feGaussianBlur stdDeviation="${n(deviation)}"/>` : "";
  let steps = "";
  for (const matrix of image ? colorMatrices(image) : []) {
    steps += `<feColorMatrix values="${matrix.map((v) => formatNumber(v, 6)).join(" ")} 0 0 0 1 0"/>`;
  }
  steps += soften(blur);
  if (shadow) {
    steps += `<feOffset result="a"/>${soften(shadow.blur / 2)}<feOffset dx="${n(shadow.x)}" dy="${n(shadow.y)}" result="b"/><feFlood flood-color="${escapeXml(shadow.color)}"/><feComposite in2="b" operator="in" result="c"/><feComposite in="a" in2="c"/>`;
  }
  if (!steps || !box) return "";
  // The font of another device can be wider
  const room = shape.type === "path" && shape.text ? box.width : 0;
  return `<filter id="p2d-${nameOf(shape.id)}" filterUnits="userSpaceOnUse" x="${n(box.x - room)}" y="${n(box.y)}" width="${n(box.width + 2 * room)}" height="${n(box.height)}" color-interpolation-filters="sRGB">${steps}</filter>`;
}

/**
 * Renders `scene` to an SVG string (no DOM needed; within the SVG 1.1 feature set). The result is meant to look the same as canvas (`drawScene`):
 * - `globalAlpha` becomes `fill-opacity` / `stroke-opacity` (canvas applies it to fill and stroke separately; `opacity` would change how overlaps look)
 * - Neighboring shapes of a group are in a `<g>` without attributes; a group that another shape lies between is several
 * - The shadow, the blur and the image colors are one `<filter>` for the shape; its id is made of the id of the shape
 * - Stroke values are always written out (the default `miterLimit` is 10 in canvas and 4 in SVG)
 */
export function renderToSVG(
  scene: Scene,
  options: RenderToSVGOptions = {},
  motions?: SVGMotions,
): string {
  const precision = options.precision ?? 6;
  if (!Number.isInteger(precision) || precision < 0 || precision > 20) {
    throw new RangeError("precision must be an integer from 0 to 20");
  }
  const { theme, background = true } = options;
  if (theme !== undefined && theme !== "light" && theme !== "dark" && theme !== "auto") {
    throw new TypeError('theme must be "light", "dark" or "auto"');
  }
  if (typeof background !== "boolean") throw new TypeError("background must be true or false");
  const { paint, classAttribute, css } = painterFor(theme, themeOf(scene.background));
  const n = (v: number): string => {
    if (!Number.isFinite(v)) throw new RangeError(`non-finite number: ${v}`);
    return formatNumber(v, precision);
  };
  const box = motions?.box ?? exportBox(scene);
  const w = n(box.width);
  const h = n(box.height);
  const at = box.x || box.y ? ` x="${n(box.x)}" y="${n(box.y)}"` : "";
  let body = "";
  if (background && scene.background !== undefined) {
    body += `<rect${at} width="${w}" height="${h}"${paint("fill", scene.background, true)}${classAttribute()}/>`;
  }
  const shapes = sortedShapes(scene);
  const groups = groupsOf(shapes);
  let open: string[] = [];
  const goInto = (paths: string[]): void => {
    const differs = open.findIndex((path, i) => path !== paths[i]);
    const kept = differs < 0 ? open.length : differs;
    body += "</g>".repeat(open.length - kept);
    for (const path of paths.slice(kept)) body += animated(motions?.ofGroup(path));
    open = paths;
  };
  const elementOf = (shape: Shape, { fill, stroke, alpha }: ResolvedStyle, mask = ""): string => {
    const text = shape.type === "path" && shape.text;
    const image = imageOf(shape);
    const transform = shape.transform?.some((v, i) => v !== IDENTITY[i])
      ? ` transform="matrix(${shape.transform.map(n).join(" ")})"`
      : "";
    if (image) {
      return `<image${transform}${mask} href="${escapeXml(image.src)}" x="0" y="0" width="${n(image.width)}" height="${n(image.height)}" preserveAspectRatio="none"${alpha === 1 ? "" : ` opacity="${n(alpha)}"`}/>`;
    }
    if (text && fill) {
      const { size } = text;
      let element = `<text${transform}${mask}${paint("fill", fill.color)}`;
      if (alpha !== 1) element += ` fill-opacity="${n(alpha)}"`;
      element += ` font-family="${escapeXml(text.family)}" font-size="${n(size)}" xml:space="preserve"${classAttribute()}>`;
      textLines(text.value).forEach((line, i) => {
        element += `<tspan x="0" y="${n(baselineOf(i, size))}">${escapeXml(line)}</tspan>`;
      });
      return `${element}</text>`;
    }
    let attrs = `d="${escapeXml(shapeD(shape))}"${transform}${mask}`;
    if (fill) {
      attrs += `${paint("fill", fill.color)} fill-rule="${escapeXml(fill.rule)}"`;
      if (alpha !== 1) attrs += ` fill-opacity="${n(alpha)}"`;
    } else {
      attrs += ' fill="none"';
    }
    if (stroke) {
      attrs += `${paint("stroke", stroke.color)} stroke-width="${n(stroke.width)}"`;
      attrs += ` stroke-linecap="${escapeXml(stroke.cap)}" stroke-linejoin="${escapeXml(stroke.join)}"`;
      attrs += ` stroke-miterlimit="${n(stroke.miterLimit)}"`;
      if (stroke.dash.length > 0) {
        attrs += ` stroke-dasharray="${stroke.dash.map(n).join(" ")}"`;
        if (stroke.dashOffset !== 0) attrs += ` stroke-dashoffset="${n(stroke.dashOffset)}"`;
      }
      if (alpha !== 1) attrs += ` stroke-opacity="${n(alpha)}"`;
    }
    return `<path ${attrs}${classAttribute()}/>`;
  };
  for (const shape of shapes) {
    const style = resolveStyle(shape.style);
    const { fill, stroke } = style;
    const text = shape.type === "path" && shape.text;
    if (shape.hidden || (!imageOf(shape) && !fill && (text || !stroke))) continue;
    goInto(
      pathsOf(shape).filter(
        (path) => (groups.get(path)?.length ?? 0) > 1 || motions?.ofGroup(path) !== undefined,
      ),
    );
    const motion = motions?.of(shape);
    const effects = effectsOf(shape, style, n, motion?.box);
    const masks = motions?.masksOf(shape);
    let content = masks?.markup ?? "";
    if (!masks) content = elementOf(shape, style);
    else {
      const isLine = stroke && !text && !imageOf(shape);
      if (fill || !isLine) content += elementOf(shape, { ...style, stroke: null }, masks.fill);
      if (isLine) content += elementOf(shape, { ...style, fill: null }, masks.line);
    }
    const element = moving(content, motion?.insideTheFilter);
    // Around the shape, so that the transform of the shape does not turn or stretch its effects
    body += moving(
      effects ? `${effects}<g filter="url(#p2d-${nameOf(shape.id)})">${element}</g>` : element,
      motion?.around,
    );
  }
  goInto([]);
  const styles = (motions?.css ?? "") + css();
  if (styles) body = `<style>${styles}</style>${body}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${n(box.x)} ${n(box.y)} ${w} ${h}">${body}</svg>`;
}
