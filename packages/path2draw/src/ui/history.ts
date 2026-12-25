import { frozenShapes } from "../pointer/internals.ts";
import { activeElementOf } from "./active-element.ts";
import { type ButtonSpec, mountButtons, shortcutHint } from "./buttons.ts";
import { type StartedEditor, stepHistory } from "./started-editor.ts";
import { createSvgIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

/**
 * The options of {@link mountHistory}.
 */
export interface HistoryOptions {
  undo?: boolean;
  /** False leaves out the button that removes every shape. The default is true. */
  clear?: boolean;
  /**
   * Asked before every shape is removed. Return false (or a promise of false) to keep the
   * drawing. Without it, the button removes every shape at once.
   */
  confirmClear?: () => boolean | Promise<boolean>;
  /** Called after the button removed every shape (not when `confirmClear` said no). */
  onClear?: () => void;
}

const svg = (d: string) => () => createSvgIcon(d);

const NEW_PAGE =
  "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11v6M9 14h6";

function keepTheKeysOfTheApp(disabledButton: HTMLElement): void {
  disabledButton.closest<HTMLElement>(".p2d-app")?.focus({ preventScroll: true });
}

function clearCommand(
  editor: StartedEditor,
  { confirmClear, onClear }: Pick<HistoryOptions, "confirmClear" | "onClear">,
): ButtonSpec & { destroy(): void } {
  const { drawing, labels } = editor;
  let destroyed = false;
  const someoneEditsAShape = (): boolean => {
    const frozen = frozenShapes(drawing);
    return frozen.size > 0 && drawing.shapes.some((shape) => frozen.has(shape.id));
  };
  return {
    name: labels.clear,
    icon: svg(NEW_PAGE),
    disabled: () => drawing.shapes.length === 0 || someoneEditsAShape(),
    async click(button) {
      if (confirmClear && !(await confirmClear())) return;
      if (destroyed || editor.disabled || someoneEditsAShape()) return;
      const hadFocus = activeElementOf(button) === button;
      drawing.cancel();
      drawing.remove(drawing.shapes.map((shape) => shape.id));
      if (hadFocus) keepTheKeysOfTheApp(button);
      onClear?.();
    },
    destroy() {
      destroyed = true;
    },
  };
}

/**
 * Adds undo, redo and clear buttons to the container. A button is disabled when there is nothing
 * to undo or redo, when there is no shape to clear, and while the editor is disabled. Clearing is
 * one step of the history, so Undo brings every shape back.
 */
export function mountHistory(
  container: HTMLElement,
  editor: StartedEditor,
  options: HistoryOptions = {},
): Part {
  const { undo = true, clear = true } = options;
  const { drawing, labels } = editor;
  const newPage = clear ? clearCommand(editor, options) : undefined;
  const part = mountButtons(container, editor, {
    kind: "history",
    legend: labels.history,
    buttons: [
      ...(undo
        ? [
            {
              name: labels.undo,
              title: shortcutHint(labels.undo, "Z"),
              icon: svg("M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"),
              disabled: () => !drawing.canUndo,
              click: () => stepHistory(editor, "undo"),
            },
            {
              name: labels.redo,
              title: shortcutHint(labels.redo, "Shift+Z"),
              icon: svg("m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"),
              disabled: () => !drawing.canRedo,
              click: () => stepHistory(editor, "redo"),
            },
          ]
        : []),
      ...(newPage ? [newPage] : []),
    ],
  });
  return {
    element: part.element,
    destroy() {
      newPage?.destroy();
      part.destroy();
    },
  };
}
