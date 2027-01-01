import type { Drawing, ShapeData, ShapeFilter, ShapeMotion } from "../index.ts";
import {
  filtersOfGroup,
  frozenShapes,
  given,
  groupsOf,
  idOf,
  levelAround,
  levelsOf,
  motionOfGroup,
  partsOf,
  pathsOf,
} from "../pointer/internals.ts";

function committedSelection({ shapes, selection }: Drawing): ShapeData[] {
  const ids = new Set(selection.ids);
  return shapes.filter((shape) => ids.has(shape.id));
}

export const selectedPartsOf = (drawing: Drawing) =>
  partsOf(groupsOf(drawing.shapes), committedSelection(drawing));

export function groupActionOf(drawing: Drawing): "group" | "ungroup" | undefined {
  const parts = selectedPartsOf(drawing);
  if (parts.length > 1) return "group";
  return (parts[0]?.length ?? 0) > 1 ? "ungroup" : undefined;
}

/** The selected shape or group, and what it has of this: of groups with the same shapes, the one that has some */
function targetOf<T>(
  drawing: Drawing,
  ofShape: (shape: ShapeData) => T | undefined,
  ofGroup: (members: readonly ShapeData[], id: string) => T | undefined,
): { readonly id: string; readonly has: T | undefined } | undefined {
  const selected = committedSelection(drawing);
  const [first] = selected;
  const groups = groupsOf(drawing.shapes);
  if (!first || partsOf(groups, selected).length > 1) return undefined;
  const wholeGroups = pathsOf(first).flatMap((path) => {
    const members = groups.get(path) ?? [];
    const selectable = members.filter((shape) => !shape.hidden && !shape.locked);
    const isSelected =
      selectable.length === selected.length &&
      selected.every((shape) => selectable.includes(shape));
    const id = idOf(path);
    return isSelected ? [{ id, has: ofGroup(members, id) }] : [];
  });
  return (
    wholeGroups.find(({ has }) => has) ??
    (selected.length === 1 ? { id: first.id, has: ofShape(first) } : wholeGroups[0])
  );
}

export function motionTargetOf(
  drawing: Drawing,
): { readonly id: string; readonly motion: ShapeMotion | undefined } | undefined {
  const target = targetOf(drawing, ({ motion }) => motion, motionOfGroup);
  return target && { id: target.id, motion: target.has };
}

export function filterTargetOf(
  drawing: Drawing,
): { readonly id: string; readonly filters: readonly ShapeFilter[] } | undefined {
  const target = targetOf(drawing, ({ filter }) => filter, filtersOfGroup);
  return target && { id: target.id, filters: target.has ?? [] };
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
