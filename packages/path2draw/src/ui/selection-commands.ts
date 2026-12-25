import type { Drawing } from "../index.ts";
import { nudgeStep } from "./dots.ts";
import { selectionDuplicator } from "./duplicate-selection.ts";
import type { Editor } from "./editor.ts";
import { selectionWithHiddenAndLocked, selectOuterGroup } from "./groups.ts";
import { isInfinite } from "./infinite.ts";
import { unitsPerPixelOf } from "./units-per-pixel.ts";

const RESIZE_STEP = 1.1;
const SMALLEST_SIDE = 4;
const NUDGE = 1;
const NUDGE_FAR = 10;

function transformSelection(drawing: Drawing, dx: number, dy: number, factor = 1): void {
  const { bounds: box } = drawing.selection;
  if (!box || drawing.active) return;
  if (factor < 1 && Math.max(box.width, box.height) * factor < SMALLEST_SIDE) return;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const move = new DOMMatrix().translate(dx, dy).translate(x, y).scale(factor).translate(-x, -y);
  drawing.update(
    selectionWithHiddenAndLocked(drawing).map(({ id }) => ({ id, transformBy: move })),
  );
}

/** What the keys do to the selected shapes. */
export interface SelectionCommands {
  duplicate(): void;
  /** Selects the next group around the selection, or nothing when there is none and with the tool `edit` */
  leave(): void;
  resize(bigger: boolean): void;
  nudge(way: readonly [number, number], far: boolean): void;
}

export function selectionCommands(editor: Editor, canvas: HTMLCanvasElement): SelectionCommands {
  const { drawing } = editor;
  return {
    duplicate: selectionDuplicator(drawing, canvas),
    leave() {
      if (editor.tool === "edit" || !selectOuterGroup(drawing)) drawing.select([]);
    },
    resize: (bigger) => transformSelection(drawing, 0, 0, bigger ? RESIZE_STEP : 1 / RESIZE_STEP),
    nudge([x, y], far) {
      const one = isInfinite(drawing) ? nudgeStep(unitsPerPixelOf(drawing, canvas)) : NUDGE;
      const step = far ? NUDGE_FAR * one : one;
      transformSelection(drawing, x * step, y * step);
    },
  };
}
