import type { Bounds } from "../core/bounds.ts";
import { colorMatrices } from "../core/color-matrices.ts";
import { formatNumber } from "../core/commands.ts";
import { boundsWithEffects, exportBox } from "../core/drawn-bounds.ts";
import { groupsOf, pathsOf } from "../core/groups.ts";
import { imageOf } from "../core/image.ts";
import { IDENTITY } from "../core/matrix.ts";
import { asSeen } from "../core/morph-pairs.ts";
import { sortedShapes } from "../core/patch.ts";
import { strokeToPathData } from "../core/stroke.ts";
import { type ResolvedStyle, resolveStyle } from "../core/style.ts";
import { baselineOf, textLines } from "../core/text.ts";
import { colorIn, themeOf } from "../core/theme.ts";
import type { Scene, Shape } from "../core/types.ts";
import { element, linkTo } from "./markup.ts";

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

const asDrawn = (color: string): string => color;

/**
 * The colors of an element for its attributes: as drawn, or for the other theme. With `"auto"`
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
        const className = `p2d-${other}-${attribute}-${changed.replace("#", "")}`;
        rules.set(className, `.${CSS.escape(className)}{${attribute}:${changed}}`);
        classes.push(className);
      }
      return theme === "auto" ? color : changed;
    },
    /** The `class` for what `paint` gave since the last call, so it is the last attribute */
    classNames(): string | undefined {
      const names = classes.join(" ") || undefined;
      classes = [];
      return names;
    },
    /** How to change a color: with `"auto"`, for the theme it was drawn for and for the other */
    versions: [
      ...(theme === undefined || theme === "auto" || theme === drawnFor ? [asDrawn] : []),
      ...(theme === "auto" || theme === other ? [(color: string) => colorIn(other, color)] : []),
    ],
    /** Shows an element in one of the themes only. Without CSS, it is the one it was drawn for */
    onlyIn(isOther: boolean, one: Element): void {
      const name = `p2d-only-${isOther ? other : drawnFor}`;
      rules.set(name, `.${name}{display:${isOther ? "inline" : "none"}}`);
      withClass(one, name);
      if (isOther) one.setAttribute("display", "none");
    },
    css: () =>
      rules.size ? `@media (prefers-color-scheme:${other}){${[...rules.values()].join("")}}` : "",
  };
}

/** The class of each element with an animation in it, which stops it for those who asked for less motion */
export const MOVING = "p2d-moving";

/** The classes of a shape that turns into another, and of the same shape at rest, which is hidden */
export const MORPHING = "p2d-morphing";
export const AT_REST_CLASS = "p2d-at-rest";

/** The elements that animate the element they are in: a copy of them goes into each */
type Animations = readonly Element[];

/** Each `<filter>` with what puts it on, the first one first */
type Filters = readonly { readonly filter: Element; readonly animations: Animations }[];

interface Morphing {
  /** At rest. Without a `fill` and a `stroke`, its colors do not change */
  readonly attributes: Readonly<Record<string, string>>;
  readonly animations: Animations;
}

export interface SVGMotions {
  readonly css: string;
  readonly box: Bounds;
  ofGroup(path: string): Animations | undefined;
  filtersOfGroup(path: string): Filters | undefined;
  of(shape: Shape):
    | {
        readonly around: readonly Animations[];
        readonly insideTheFilter: readonly Animations[];
        readonly filters: Filters;
        readonly box: Bounds;
      }
    | undefined;
  /** What shows only a part of the shape: the `<mask>`s, and the `mask` of its fill and of its line */
  masksOf(
    shape: Shape,
  ):
    | { readonly markup: readonly Element[]; readonly fill: string; readonly line: string }
    | undefined;
  /**
   * What animates the form of the shape and, with its colors changed by `recolor`, its look. The `d`
   * of its attributes is built as those of the animations: WebKit draws a broken path when the `d`
   * under a frozen animation has another number of curves.
   */
  morphOf(shape: Shape): ((recolor: (css: string) => string) => Morphing) | undefined;
}

const withClass = (one: Element, name: string): void =>
  one.setAttribute("class", [one.getAttribute("class"), name].filter(Boolean).join(" "));

/** The path which the animations change, and hidden beside it the path at rest. */
function morphing(
  atRest: Element,
  path: Element,
  { attributes, animations }: Morphing,
): [path: Element, atRest: Element] {
  // An animation goes before the class that has the color of the other theme
  if (attributes.fill ?? attributes.stroke) path.removeAttribute("class");
  for (const [name, value] of Object.entries(attributes)) path.setAttribute(name, value);
  withClass(path, MORPHING);
  for (const animation of animations) path.appendChild(animation);
  withClass(atRest, AT_REST_CLASS);
  atRest.setAttribute("display", "none");
  return [path, atRest];
}

const animated = (animations: Animations | undefined, content: readonly Element[]): Element =>
  element("g", { class: animations && MOVING }, [
    ...(animations ?? []).map((one) => one.cloneNode(true) as Element),
    ...content,
  ]);

const moving = (content: readonly Element[], motions: readonly Animations[] = []) =>
  motions.reduceRight((inside, animations) => [animated(animations, inside)], content);

/** The picture with the filters on it. Each `<filter>` is there once, also when its group is in parts. */
const filteredBy = (filters: Filters = [], picture: readonly Element[]): readonly Element[] =>
  filters.reduce<readonly Element[]>(
    (inside, { filter, animations }) => [
      ...(filter.parentNode ? [] : [filter]),
      animated(animations, inside),
    ],
    picture,
  );

/** The `d` of a shape (for a stroke, built from the point list). */
export function shapeD(shape: Shape): string {
  return shape.type === "path" ? shape.d : strokeToPathData(shape);
}

function effectsOf(
  shape: Shape,
  { shadow, blur }: ResolvedStyle,
  n: (v: number) => string,
  box = boundsWithEffects(shape),
): Element | undefined {
  const image = imageOf(shape);
  const soften = (deviation: number) =>
    deviation ? [element("feGaussianBlur", { stdDeviation: n(deviation) })] : [];
  const steps = (image ? colorMatrices(image) : []).map((matrix) =>
    element("feColorMatrix", {
      values: `${matrix.map((v) => formatNumber(v, 6)).join(" ")} 0 0 0 1 0`,
    }),
  );
  steps.push(...soften(blur));
  if (shadow) {
    steps.push(
      element("feOffset", { result: "a" }),
      ...soften(shadow.blur / 2),
      element("feOffset", { dx: n(shadow.x), dy: n(shadow.y), result: "b" }),
      element("feFlood", { "flood-color": shadow.color }),
      element("feComposite", { in2: "b", operator: "in", result: "c" }),
      element("feComposite", { in: "a", in2: "c" }),
    );
  }
  if (!steps.length || !box) return undefined;
  // The font of another device can be wider
  const room = shape.type === "path" && shape.text ? box.width : 0;
  return element(
    "filter",
    {
      id: `p2d-${shape.id}`,
      filterUnits: "userSpaceOnUse",
      x: n(box.x - room),
      y: n(box.y),
      width: n(box.width + 2 * room),
      height: n(box.height),
      "color-interpolation-filters": "sRGB",
    },
    steps,
  );
}

/** The options with their defaults, or an error */
export function checkedOptions(options: RenderToSVGOptions) {
  const { precision = 6, theme, background = true } = options;
  if (!Number.isInteger(precision) || precision < 0 || precision > 20) {
    throw new RangeError("precision must be an integer from 0 to 20");
  }
  if (theme !== undefined && theme !== "light" && theme !== "dark" && theme !== "auto") {
    throw new TypeError('theme must be "light", "dark" or "auto"');
  }
  if (typeof background !== "boolean") throw new TypeError("background must be true or false");
  return { precision, theme, background };
}

export const notFinite = (value: number): RangeError =>
  new RangeError(`non-finite number: ${value}`);

/**
 * Renders `scene` to an SVG string (within the SVG 1.1 feature set). The result is meant to look the same as canvas (`drawScene`):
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
  const { precision, theme, background } = checkedOptions(options);
  const { paint, classNames, css, versions, onlyIn } = painterFor(theme, themeOf(scene.background));
  const n = (v: number): string => {
    if (!Number.isFinite(v)) throw notFinite(v);
    return formatNumber(v, precision);
  };
  const box = motions?.box ?? exportBox(scene);
  const w = n(box.width);
  const h = n(box.height);
  const body: Element[] = [];
  if (background && scene.background !== undefined) {
    const isMoved = box.x || box.y;
    body.push(
      element("rect", {
        x: isMoved ? n(box.x) : undefined,
        y: isMoved ? n(box.y) : undefined,
        width: w,
        height: h,
        fill: paint("fill", scene.background, true),
        class: classNames(),
      }),
    );
  }
  // What plays has only one shape of each morph
  const shapes = sortedShapes(motions ? scene : asSeen(scene));
  const groups = groupsOf(shapes);
  /** The groups that are open, from the outermost, each with what is in it so far */
  const open: { readonly path: string; readonly content: Element[] }[] = [];
  const inside = () => open.at(-1)?.content ?? body;
  const goInto = (paths: readonly string[]): void => {
    const differs = open.findIndex(({ path }, i) => path !== paths[i]);
    const kept = differs < 0 ? open.length : differs;
    while (open.length > kept) {
      const { path, content } = open.pop() as (typeof open)[number];
      inside().push(
        animated(motions?.ofGroup(path), filteredBy(motions?.filtersOfGroup(path), content)),
      );
    }
    for (const path of paths.slice(kept)) open.push({ path, content: [] });
  };
  const elementOf = (shape: Shape, { fill, stroke, alpha }: ResolvedStyle, mask?: string) => {
    const text = shape.type === "path" && shape.text;
    const image = imageOf(shape);
    const transform = shape.transform?.some((v, i) => v !== IDENTITY[i])
      ? `matrix(${shape.transform.map(n).join(" ")})`
      : undefined;
    const opacity = alpha === 1 ? undefined : n(alpha);
    if (image) {
      return element("image", {
        transform,
        mask,
        href: image.src,
        x: "0",
        y: "0",
        width: n(image.width),
        height: n(image.height),
        preserveAspectRatio: "none",
        opacity,
      });
    }
    if (text && fill) {
      const { size } = text;
      return element(
        "text",
        {
          transform,
          mask,
          fill: paint("fill", fill.color),
          "fill-opacity": opacity,
          "font-family": text.family,
          "font-size": n(size),
          "xml:space": "preserve",
          class: classNames(),
        },
        textLines(text.value).map((line, i) =>
          element("tspan", { x: "0", y: n(baselineOf(i, size)) }, line),
        ),
      );
    }
    const attributes: Record<string, string | undefined> = {
      d: shapeD(shape),
      transform,
      mask,
      fill: fill ? paint("fill", fill.color) : "none",
      "fill-rule": fill?.rule,
      "fill-opacity": fill ? opacity : undefined,
    };
    if (stroke) {
      attributes.stroke = paint("stroke", stroke.color);
      attributes["stroke-width"] = n(stroke.width);
      attributes["stroke-linecap"] = stroke.cap;
      attributes["stroke-linejoin"] = stroke.join;
      attributes["stroke-miterlimit"] = n(stroke.miterLimit);
      if (stroke.dash.length > 0) {
        attributes["stroke-dasharray"] = stroke.dash.map(n).join(" ");
        if (stroke.dashOffset !== 0) attributes["stroke-dashoffset"] = n(stroke.dashOffset);
      }
      attributes["stroke-opacity"] = opacity;
    }
    attributes.class = classNames();
    return element("path", attributes);
  };
  const morphsOf = (
    shape: Shape,
    style: ResolvedStyle,
    morph: NonNullable<ReturnType<SVGMotions["morphOf"]>>,
  ): Element[] => {
    const pairs = versions.map((recolor) => {
      const now = morph(recolor);
      const { fill, stroke } = now.attributes;
      // It has the attributes of a paint that only the other form has too
      const all = resolveStyle({
        ...shape.style,
        ...(fill && !style.fill && { fillStyle: "none" }),
        ...(stroke && !style.stroke && { strokeStyle: "none" }),
      });
      return morphing(elementOf(shape, style), elementOf(shape, all), now);
    });
    const [[path, atRest], other] = pairs as [(typeof pairs)[0], (typeof pairs)[0]?];
    if (!other || path.isEqualNode(other[0])) return [path, atRest];
    onlyIn(false, path);
    onlyIn(true, other[0]);
    return [path, other[0], atRest];
  };
  for (const shape of shapes) {
    const style = resolveStyle(shape.style);
    const { fill, stroke } = style;
    const text = shape.type === "path" && shape.text;
    if (shape.hidden || (!imageOf(shape) && !fill && (text || !stroke))) continue;
    goInto(
      pathsOf(shape).filter(
        (path) =>
          (groups.get(path)?.length ?? 0) > 1 ||
          motions?.ofGroup(path) !== undefined ||
          motions?.filtersOfGroup(path) !== undefined,
      ),
    );
    const motion = motions?.of(shape);
    const effects = effectsOf(shape, style, n, motion?.box);
    const masks = motions?.masksOf(shape);
    const content: Element[] = [];
    const morph = motions?.morphOf(shape);
    if (morph) content.push(...morphsOf(shape, style, morph));
    else if (!masks) content.push(elementOf(shape, style));
    else {
      const isLine = stroke && !text && !imageOf(shape);
      content.push(...masks.markup);
      if (fill || !isLine) content.push(elementOf(shape, { ...style, stroke: null }, masks.fill));
      if (isLine) content.push(elementOf(shape, { ...style, fill: null }, masks.line));
    }
    const drawn = moving(content, motion?.insideTheFilter);
    // Around the shape, so that the transform of the shape does not turn or stretch its effects
    const withEffects = effects
      ? [effects, element("g", { filter: linkTo(`p2d-${shape.id}`) }, drawn)]
      : drawn;
    const filtered = filteredBy(motion?.filters, withEffects);
    inside().push(...moving(filtered, motion?.around));
  }
  goInto([]);
  const styles = (motions?.css ?? "") + css();
  if (styles) body.unshift(element("style", {}, styles));
  const svg = element(
    "svg",
    {
      width: w,
      height: h,
      viewBox: `${n(box.x)} ${n(box.y)} ${w} ${h}`,
    },
    body,
  );
  return new XMLSerializer().serializeToString(svg);
}
