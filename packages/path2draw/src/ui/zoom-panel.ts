import { activeElementOf } from "./active-element.ts";
import type { Editor } from "./editor.ts";
import { el } from "./el.ts";
import { isInfinite } from "./infinite.ts";
import { bindPopup, isPopupOpen } from "./popup.ts";
import { createSvgIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";
import { ZOOM_STEP, type ZoomButton } from "./zoom-bar.ts";

const FIT_ICON = () => createSvgIcon("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5");

let zooms = 0;

/**
 * Gives the button of the zoom the panel it opens: "−", "100%" (it puts the view back where it
 * starts: 100%, and the paper where it was), "+" and, on an infinite canvas, the one that shows
 * everything drawn. They zoom around the middle of the view, and stay open while they are pressed.
 * A press outside closes them, and gives the focus back unless it put it on another control.
 */
export function mountZoomPanel({ trigger }: ZoomButton, editor: Editor, fitAll: () => void): Part {
  const { drawing, labels } = editor;
  const panel = el("div", "p2d-zoom-panel");
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", labels.zoom);

  const button = (name: string, face: string | Node, click: () => void) => {
    const b = el("button", "p2d-button p2d-zoom-button");
    b.type = "button";
    b.setAttribute("aria-label", name);
    b.title = name;
    b.append(face);
    b.addEventListener("click", click);
    panel.append(b);
    return b;
  };
  const buttons = [
    button(labels.zoomOut, "−", () => {
      drawing.changeCanvas({ zoom: drawing.view.zoom / ZOOM_STEP });
    }),
    button(labels.resetZoom, "100%", () => {
      drawing.changeCanvas({ reset: true });
    }),
    button(labels.zoomIn, "+", () => {
      drawing.changeCanvas({ zoom: drawing.view.zoom * ZOOM_STEP });
    }),
  ];
  if (isInfinite(drawing)) {
    const icon = el("span", "p2d-icon");
    icon.append(FIT_ICON());
    buttons.push(button(labels.fitAll, icon, fitAll));
  }

  trigger.after(panel);
  bindPopup(trigger, panel, `p2d-zoom-${++zooms}`, () => buttons[0]?.focus());
  panel.addEventListener("toggle", () => {
    if (isPopupOpen(panel)) return;
    const focused = activeElementOf(trigger);
    const nothingElseTookFocus = !focused || focused.contains(trigger);
    if (nothingElseTookFocus) trigger.focus();
  });

  const stop = editor.watch(() => {
    for (const b of buttons) b.disabled = editor.disabled;
  });
  return {
    element: panel,
    destroy() {
      stop();
      panel.remove();
    },
  };
}
