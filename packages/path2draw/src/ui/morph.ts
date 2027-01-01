import type { Drawing, PathStyle, ShapeData, ShapeMotion } from "../index.ts";
import { toolEnvOf } from "../pointer/internals.ts";
import { drawnPathData, styleAtScale } from "./drawn.ts";
import { motionTargetOf, selectedPartsOf } from "./groups.ts";

type Six = NonNullable<ShapeData["transform"]>;
type Morph = Extract<ShapeMotion, { readonly type: "morph" }>;

/** The two selected shapes of which the lower one can turn into the upper one. */
export function morphPairOf(
  drawing: Drawing,
): { readonly lower: ShapeData; readonly upper: ShapeData } | undefined {
  const parts = selectedPartsOf(drawing);
  // Two shapes that are a whole group have the motions of the group
  if (parts.length !== 2 || motionTargetOf(drawing)) return undefined;
  const both = new Set(parts.flat().map(({ id }) => id));
  const [lower, upper, more] = drawing.shapes.filter(({ id }) => both.has(id));
  if (!lower || !upper || more) return undefined;
  const isForm = ({ text, image }: ShapeData) => !text && !image;
  return isForm(lower) && isForm(upper) ? { lower, upper } : undefined;
}

type Look = NonNullable<Morph["style"]>;

/** The part of a style that a morph changes. */
function lookOf({ fillStyle, strokeStyle, lineWidth = 1, globalAlpha = 1 }: PathStyle): Look {
  return {
    ...(fillStyle !== undefined && { fillStyle }),
    ...(strokeStyle !== undefined && { strokeStyle, lineWidth }),
    ...(globalAlpha !== 1 && { globalAlpha }),
  };
}

const isSame = (a: Look, b: Look): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The form of the upper shape where it is now, and its look, in the units of the lower one. */
function formIn(
  { transform, style }: ShapeData,
  upper: ShapeData,
): Pick<Morph, "d" | "style"> | undefined {
  const toLower = new DOMMatrix(transform?.slice()).inverse();
  const { a, b, c, d, e, f } = toLower.multiply(new DOMMatrix(upper.transform?.slice()));
  const between: Six = [a, b, c, d, e, f];
  if (!between.every(Number.isFinite)) return undefined;
  const form = drawnPathData({ ...upper, transform: between });
  const look = lookOf(styleAtScale(upper.style, Math.sqrt(Math.abs(a * d - b * c))));
  return form ? { d: form, ...(!isSame(look, lookOf(style)) && { style: look }) } : undefined;
}

/** Makes the lower shape turn into the upper one, which leaves the paper, as one undo step. */
export function morphSelected(drawing: Drawing): boolean {
  const { lower, upper } = morphPairOf(drawing) ?? {};
  const store = toolEnvOf(drawing)?.store;
  const form = lower && upper && formIn(lower, upper);
  const shape = lower && store?.getScene().shapes[lower.id];
  if (!store || shape?.type !== "path" || !form) return false;
  const motion: Morph = { type: "morph", ...form, duration: 1 };
  store.apply([
    { op: "put", shape: { ...shape, motion } },
    { op: "delete", id: upper.id },
  ]);
  drawing.select([lower.id]);
  return true;
}

/**
 * Takes the morph away, or puts another motion in its place, and puts its other form on the paper
 * as a shape, as one undo step. Without another motion, both are selected.
 */
export function splitMorph(drawing: Drawing, instead: ShapeMotion | null = null): void {
  const [shape] = drawing.selection.shapes;
  if (shape?.motion?.type !== "morph") return;
  const { id, motion, transform, style, groups } = shape;
  const { fillStyle: _f, strokeStyle: _s, lineWidth: _w, globalAlpha: _a, ...rest } = style;
  const ids = drawing.update([
    { id, motion: instead },
    {
      d: motion.d,
      style: motion.style ? { ...rest, ...motion.style } : style,
      ...(transform && { transform }),
      ...(groups && { groups }),
    },
  ]);
  drawing.select(instead ? [id] : ids);
}
