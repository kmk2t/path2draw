import { alignShapes, type ShapeAlignment } from "../index.ts";
import { type ButtonSpec, mountButtons } from "./buttons.ts";
import type { Editor } from "./editor.ts";
import { focusOnce } from "./focus.ts";
import { selectedPartsOf } from "./groups.ts";
import type { Labels } from "./labels.ts";
import { activeElementOf, bindPopup, hidePopup, isPopupOpen } from "./popup.ts";
import { createSvgIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

export const ALIGN_ICON = "M4 3v18M8 6h12v4H8zM8 14h7v4H8z";

const BUTTONS: readonly (readonly [ShapeAlignment, keyof Labels, icon: string, atLeast: number])[] =
  [
    ["left", "alignLeft", ALIGN_ICON, 2],
    ["center", "alignCenter", "M12 3v3M12 10v4M12 18v3M5 6h14v4H5zM8 14h8v4H8z", 2],
    ["right", "alignRight", "M20 3v18M4 6h12v4H4zM9 14h7v4H9z", 2],
    ["spaceHorizontally", "spaceHorizontally", "M4 3v18M20 3v18M9 7h6v10H9z", 3],
    ["top", "alignTop", "M3 4h18M6 8h4v12H6zM14 8h4v7h-4z", 2],
    ["middle", "alignMiddle", "M3 12h3M10 12h4M18 12h3M6 5h4v14H6zM14 8h4v8h-4z", 2],
    ["bottom", "alignBottom", "M3 20h18M6 4h4v12H6zM14 9h4v7h-4z", 2],
    ["spaceVertically", "spaceVertically", "M3 4h18M3 20h18M7 9h10v6H7z", 3],
  ];

let panels = 0;

export interface SelectionAlign extends Part {
  readonly isOpen: boolean;
  openTowards(side: "above" | "below"): void;
}

export function mountSelectionAlign(
  container: HTMLElement,
  button: HTMLButtonElement,
  editor: Editor,
  canvas: HTMLCanvasElement,
  onToggle: () => void,
): SelectionAlign {
  const { drawing, labels } = editor;
  let parts = 0;
  const part = mountButtons(container, editor, {
    kind: "align-panel",
    legend: labels.align,
    buttons: BUTTONS.map(
      ([alignment, label, icon, atLeast]): ButtonSpec => ({
        name: labels[label],
        icon: () => createSvgIcon(icon),
        disabled: () => parts < atLeast,
        click: () => void alignShapes(drawing, drawing.selection.ids, alignment),
      }),
    ),
  });
  const { element: panel } = part;
  panel.setAttribute("role", "dialog");
  button.setAttribute("aria-haspopup", "dialog");
  bindPopup(button, panel, `p2d-align-${++panels}`, () =>
    panel.querySelector("button")?.focus({ preventScroll: true }),
  );
  panel.addEventListener("toggle", onToggle);

  const close = () => {
    if (!isPopupOpen(panel)) return;
    const hadFocus = panel.contains(activeElementOf(panel));
    hidePopup(panel);
    if (hadFocus) focusOnce(canvas);
  };
  const stop = editor.watch(() => {
    parts = selectedPartsOf(drawing).length;
    part.sync();
    if (editor.disabled || parts < 2) close();
  });
  return {
    element: panel,
    get isOpen() {
      return isPopupOpen(panel);
    },
    openTowards(side) {
      panel.dataset.p2dSide = side;
    },
    destroy() {
      stop();
      part.destroy();
    },
  };
}
