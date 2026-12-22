import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { fitAll, isInfinite } from "./infinite.ts";
import { createSvgIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

/** What the zoom buttons and the keys multiply the zoom by. */
export const ZOOM_STEP = 1.25;

const FIT_ICON = () => createSvgIcon("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5");

const percent = (zoom: number): string => `${Math.round(zoom * 100)}%`;

/**
 * Adds the zoom bar to the container: "−", the zoom as a percentage (it puts the view back where
 * it starts: 100%, and the paper where it was) and "+". The buttons zoom around the middle of the
 * view. The percentage is drawn by CSS
 * from `data-zoom`, and the name of the button has it after "Back to 100%", so voice control finds
 * the button by the text on it; a live region reads the percentage aloud when it changes.
 */
export function mountZoomBar(
  container: HTMLElement,
  editor: Editor,
  canvas: HTMLCanvasElement,
): Part {
  const { drawing, labels } = editor;
  const element = el("div", "p2d-zoom");

  const button = (name: string, text: string, click: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "p2d-button p2d-zoom-button";
    b.setAttribute("aria-label", name);
    b.title = name;
    b.textContent = text;
    b.addEventListener("click", click);
    element.append(b);
    return b;
  };
  const out = button(labels.zoomOut, "−", () => {
    drawing.changeCanvas({ zoom: drawing.view.zoom / ZOOM_STEP });
  });
  const reset = button(labels.resetZoom, "", () => {
    drawing.changeCanvas({ reset: true });
  });
  const showZoom = (text: string) => {
    reset.dataset.zoom = text;
    reset.setAttribute("aria-label", `${labels.resetZoom} ${text}`);
  };
  showZoom(percent(drawing.view.zoom));
  const into = button(labels.zoomIn, "+", () => {
    drawing.changeCanvas({ zoom: drawing.view.zoom * ZOOM_STEP });
  });
  const all = isInfinite(drawing)
    ? button(labels.fitAll, "", () => fitAll(drawing, canvas))
    : undefined;
  if (all) {
    const icon = el("span", "p2d-icon");
    icon.append(FIT_ICON());
    all.append(icon);
  }
  const status = el("span", "p2d-visually-hidden");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.textContent = reset.dataset.zoom ?? "";
  element.append(status);

  const sync = () => {
    const text = percent(drawing.view.zoom);
    if (text !== reset.dataset.zoom) {
      showZoom(text);
      status.textContent = text;
    }
    for (const b of all ? [out, reset, into, all] : [out, reset, into])
      b.disabled = editor.disabled;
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
