import type { Editor } from "./editor.ts";
import { el } from "./el.ts";
import { bindPopup, hidePopup, isPopupOpen, type Popup } from "./popup.ts";
import type { Part } from "./toolbar.ts";

let paints = 0;

export interface PaintPanel extends Popup, Part {
  replacePanelWhileSelected(open: (from: HTMLElement) => void): void;
}

/**
 * Gives the button of the color the panel it opens next to it. The panel is empty: mount the
 * colors and the widths into `element`. It closes on Escape and on a press outside, and stays open
 * while colors and widths are picked. Opening it moves the focus to the color or width that is
 * picked.
 */
export function mountPaintPanel(button: HTMLButtonElement, editor: Editor): PaintPanel {
  const panel = el("div", "p2d-root p2d-paint-panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", editor.labels.paint);
  button.after(panel);
  const popup = bindPopup(button, panel, `p2d-paint-${++paints}`, () => {
    const checked = [...panel.querySelectorAll<HTMLElement>("input:checked")].find(
      (el) => !el.closest(".p2d-paint-target"),
    );
    (checked ?? panel.querySelector<HTMLElement>("input"))?.focus();
  });

  let stopOpening = () => {};
  const replacePanelWhileSelected = (open: (from: HTMLElement) => void) => {
    const hasSelection = () => editor.drawing.selection.ids.length > 0;
    button.addEventListener(
      "click",
      (event) => {
        if (!hasSelection()) return;
        // Also keeps `commandfor` of the button from opening the panel
        event.preventDefault();
        event.stopImmediatePropagation();
        open(button);
      },
      { capture: true },
    );
    stopOpening = editor.watch(() => {
      if (hasSelection() && isPopupOpen(panel)) hidePopup(panel);
    });
  };

  return {
    element: panel,
    ...popup,
    replacePanelWhileSelected,
    destroy() {
      stopOpening();
      panel.remove();
    },
  };
}
