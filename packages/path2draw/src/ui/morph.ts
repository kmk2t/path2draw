import type { Drawing, ShapeData, ShapeMotion } from "../index.ts";
import { toolEnvOf } from "../pointer/internals.ts";
import { drawnPathData } from "./drawn.ts";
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

/** The form of the upper shape where it is now, in the units of the lower one. */
function formIn({ transform }: ShapeData, upper: ShapeData): string | undefined {
  const toLower = new DOMMatrix(transform?.slice()).inverse();
  const { a, b, c, d, e, f } = toLower.multiply(new DOMMatrix(upper.transform?.slice()));
  const between: Six = [a, b, c, d, e, f];
  return between.every(Number.isFinite)
    ? drawnPathData({ ...upper, transform: between })
    : undefined;
}

/** Makes the lower shape turn into the upper one, which leaves the paper, as one undo step. */
export function morphSelected(drawing: Drawing): boolean {
  const { lower, upper } = morphPairOf(drawing) ?? {};
  const store = toolEnvOf(drawing)?.store;
  const d = lower && upper && formIn(lower, upper);
  const shape = lower && store?.getScene().shapes[lower.id];
  if (!store || shape?.type !== "path" || !d) return false;
  const motion: Morph = { type: "morph", d, duration: 1 };
  store.apply([
    { op: "put", shape: { ...shape, motion } },
    { op: "delete", id: upper.id },
  ]);
  drawing.select([lower.id]);
  return true;
}

/** Takes the morph away, puts its other form on the paper as a shape, and selects both, as one undo step. */
export function splitMorph(drawing: Drawing): void {
  const [shape] = drawing.selection.shapes;
  if (shape?.motion?.type !== "morph") return;
  const { id, motion, transform, style, groups } = shape;
  const ids = drawing.update([
    { id, motion: null },
    {
      d: motion.d,
      style,
      ...(transform && { transform }),
      ...(groups && { groups }),
    },
  ]);
  drawing.select(ids);
}
