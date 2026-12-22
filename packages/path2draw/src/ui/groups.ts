import type { Drawing, ShapeData } from "../index.ts";
import {
  frozenShapes,
  given,
  groupsOf,
  levelAround,
  levelsOf,
  partsOf,
} from "../pointer/internals.ts";

function committedSelection({ shapes, selection }: Drawing): ShapeData[] {
  const ids = new Set(selection.ids);
  return shapes.filter((shape) => ids.has(shape.id));
}

export function groupActionOf(drawing: Drawing): "group" | "ungroup" | undefined {
  const parts = partsOf(groupsOf(drawing.shapes), committedSelection(drawing));
  if (parts.length > 1) return "group";
  return (parts[0]?.length ?? 0) > 1 ? "ungroup" : undefined;
}

export function selectOuterGroup(drawing: Drawing): boolean {
  const selected = committedSelection(drawing);
  const [first] = selected;
  if (!first) return false;
  const levels = levelsOf(groupsOf(drawing.shapes), first);
  const around = levels[levelAround(levels, selected)];
  const frozen = frozenShapes(drawing);
  if (!around || around.some((shape) => frozen.has(shape.id))) return false;
  drawing.select(around.map((shape) => shape.id));
  return drawing.selection.ids.length > selected.length;
}

export const selectionWithHiddenAndLocked = (drawing: Drawing): readonly ShapeData[] =>
  given(drawing.shapes, drawing.selection.ids).shapes;
