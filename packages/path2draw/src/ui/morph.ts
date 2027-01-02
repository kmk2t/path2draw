import type { Drawing, ShapeData, ShapeMotion } from "../index.ts";
import {
  frozenShapes,
  given,
  grouped,
  groupsOf,
  idOf,
  motionOfGroup,
  newShapeId,
  pathsOf,
} from "../pointer/internals.ts";
import { motionTargetOf, selectedPartsOf } from "./groups.ts";

type Morph = Extract<ShapeMotion, { readonly type: "morph" }>;

export const NEW_MORPH: Morph = { type: "morph", duration: 1 };

const areForms = (shapes: readonly ShapeData[]): boolean =>
  shapes.length === 2 && shapes.every(({ text, image }) => !text && !image);

/** The two selected shapes of which the lower one can turn into the upper one. */
export function morphPairOf(drawing: Drawing): readonly ShapeData[] | undefined {
  const parts = selectedPartsOf(drawing);
  // Two shapes that are a whole group have the motions of the group
  if (parts.length !== 2 || motionTargetOf(drawing)) return undefined;
  const both = new Set(parts.flat().map(({ id }) => id));
  const pair = drawing.shapes.filter(({ id }) => both.has(id));
  return areForms(pair) ? pair : undefined;
}

/** Whether the id is of a group whose lower shape can turn into its upper one. */
export function canMorph({ shapes }: Drawing, id: string): boolean {
  if (shapes.some((shape) => shape.id === id)) return false;
  return areForms(shapes.filter(({ groups }) => groups?.includes(id)));
}

export interface MorphForms {
  readonly before: ShapeData;
  readonly after: ShapeData;
}

/** The two shapes of the group with a morph that is selected, or that one selected shape is a form of. */
export function morphFormsOf(drawing: Drawing): MorphForms | undefined {
  const { shapes: selected } = drawing.selection;
  const [first] = selected;
  if (!first || selected.length > 2) return undefined;
  const groups = groupsOf(drawing.shapes);
  for (const path of pathsOf(first)) {
    const members = groups.get(path) ?? [];
    const motion = motionOfGroup(members, idOf(path));
    const [lower, upper] = members;
    if (
      motion?.type === "morph" &&
      lower &&
      upper &&
      areForms(members) &&
      members.every(({ hidden }) => !hidden) &&
      selected.every(({ id }) => id === lower.id || id === upper.id)
    ) {
      return (motion.to ?? "out") === "out"
        ? { before: lower, after: upper }
        : { before: upper, after: lower };
    }
  }
  return undefined;
}

export const canEditForm = (drawing: Drawing, form: ShapeData | undefined): boolean =>
  !!form && !form.locked && !frozenShapes(drawing).has(form.id);

/** Makes a group of the two selected shapes, the lower of which turns into the upper one, as one undo step. */
export function morphSelected(drawing: Drawing): boolean {
  const pair = morphPairOf(drawing);
  if (!pair) return false;
  const ids = pair.map(({ id }) => id);
  const { id, writes } = grouped(given(drawing.shapes, ids), newShapeId);
  if (!id) return false;
  drawing.update([...writes, { id, motion: NEW_MORPH }]);
  drawing.select([id]);
  return true;
}

/** The morph of a shape alone, whose other form is path data in its motion, and not a shape. */
function pathMorphOf(shape: ShapeData | undefined) {
  const { motion } = shape ?? {};
  if (!shape || motion?.type !== "morph" || motion.d === undefined) return undefined;
  const { d, ...morph } = motion;
  const { transform, style } = shape;
  const other = { d, style, ...(transform && { transform }), z: { above: shape.id } };
  return { shape, morph, other };
}

export const hasPathMorph = (drawing: Drawing): boolean =>
  !!pathMorphOf(drawing.selection.shapes[0]);

/** Makes a shape of the other form of a morph, and a morph of the group of the two, as one undo step. */
export function splitMorph(drawing: Drawing): void {
  const found = pathMorphOf(drawing.selection.shapes[0]);
  if (!found) return;
  const { shape, morph, other } = found;
  const id = newShapeId();
  const groups = [...(shape.groups ?? []), id];
  drawing.update([
    { id: shape.id, motion: null, groups },
    { ...other, groups },
    { id, motion: morph },
  ]);
  drawing.select([id]);
}

/**
 * Takes such a morph away, or puts another motion in its place, and puts its other form on the
 * paper as a shape, as one undo step. Without another motion, both are selected.
 */
export function replacePathMorph(drawing: Drawing, motion: ShapeMotion | null): void {
  const found = pathMorphOf(drawing.selection.shapes[0]);
  if (!found) return;
  const { id, groups } = found.shape;
  const ids = drawing.update([
    { id, motion },
    { ...found.other, ...(groups && { groups }) },
  ]);
  drawing.select(motion ? [id] : ids);
}
