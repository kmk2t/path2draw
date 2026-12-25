import type { Edges } from "./clear-room.ts";
import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { fitAll, isInfinite } from "./infinite.ts";
import { activeElementOf, bindPopup, isPopupOpen } from "./popup.ts";
import { createSvgIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

/** What the zoom buttons and the keys multiply the zoom by. */
export const ZOOM_STEP = 1.25;

const FIT_ICON = () => createSvgIcon("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5");

const percent = (zoom: number): string => `${Math.round(zoom * 100)}%`;

let zooms = 0;

/**
 * Adds the zoom to the container: one button that shows it as a percentage and opens the zoom
 * buttons: "−", "100%" (it puts the view back where it starts: 100%, and the paper where it was),
 * "+" and, on an infinite canvas, the one that shows everything drawn. They zoom around the middle
 * of the view, and stay open while they are pressed. A press outside closes them, and gives the
 * focus back unless it put it on another control. A live region outside of the popover reads the
 * percentage aloud when it changes, also by a key or a pinch while the popover is closed.
 */
export function mountZoomBar(
  container: HTMLElement,
  editor: Editor,
  canvas: HTMLCanvasElement,
  room: () => Edges,
): Part {
  const { drawing, labels } = editor;
  const element = el("div", "p2d-zoom");
  const trigger = el("button", "p2d-button p2d-zoom-level");
  trigger.type = "button";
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
    buttons.push(button(labels.fitAll, icon, () => fitAll(drawing, canvas, room())));
  }

  const status = el("span", "p2d-visually-hidden");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  element.append(trigger, panel, status);
  bindPopup(trigger, panel, `p2d-zoom-${++zooms}`, () => buttons[0]?.focus());
  panel.addEventListener("toggle", () => {
    if (isPopupOpen(panel)) return;
    const focused = activeElementOf(trigger);
    const nothingElseTookFocus = !focused || focused.contains(trigger);
    if (nothingElseTookFocus) trigger.focus();
  });

  const sync = () => {
    const text = percent(drawing.view.zoom);
    if (text !== trigger.textContent) {
      trigger.textContent = text;
      trigger.title = `${labels.zoom} ${text}`;
      trigger.setAttribute("aria-label", trigger.title);
      status.textContent = text;
    }
    for (const b of [trigger, ...buttons]) b.disabled = editor.disabled;
  };
  const stopView = drawing.onChange((change) => {
    if (change.view) sync();
  });
  const stop = editor.watch(sync);

  container.append(element);
  return {
    element,
    destroy() {
      stopView();
      stop();
      element.remove();
    },
  };
}
