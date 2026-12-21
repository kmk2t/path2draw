import type { Bounds } from "./bounds.ts";

const shownAreas = new WeakMap<object, () => Bounds>();

/** Lets {@link placingArea} read the part of `drawing` in view. `draw` calls it for each drawing. */
export function setShownArea(drawing: object, area: () => Bounds): void {
  shownAreas.set(drawing, area);
}

/**
 * Where something is placed "as large as fits in the drawing", in drawing units: the whole sheet,
 * or the part in view on an infinite canvas (an empty box at the origin for a drawing `draw` did
 * not make).
 */
export function placingArea(drawing: { readonly width: number; readonly height: number }): Bounds {
  const { width, height } = drawing;
  if (Number.isFinite(width)) return { x: 0, y: 0, width, height };
  return shownAreas.get(drawing)?.() ?? { x: 0, y: 0, width: 0, height: 0 };
}
