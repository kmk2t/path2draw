import { el } from "./el.ts";
import type { StartedEditor } from "./started-editor.ts";
import type { Part } from "./toolbar.ts";

/** What the zoom buttons and the keys multiply the zoom by. */
export const ZOOM_STEP = 1.25;

const percent = (zoom: number): string => `${Math.round(zoom * 100)}%`;

export interface ZoomButton extends Part {
  readonly trigger: HTMLButtonElement;
}

/**
 * Adds to the container the button that shows the zoom as a percentage. `mountZoomPanel` gives it
 * the zoom buttons it opens. A live region reads the percentage aloud when it changes, also by a
 * key or a pinch while they are closed.
 */
export function mountZoomButton(container: HTMLElement, editor: StartedEditor): ZoomButton {
  const { drawing, labels } = editor;
  const element = el("div", "p2d-zoom");
  const trigger = el("button", "p2d-button p2d-zoom-level");
  trigger.type = "button";
  const status = el("span", "p2d-visually-hidden");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  element.append(trigger, status);

  const sync = () => {
    const text = percent(drawing.view.zoom);
    if (text !== trigger.textContent) {
      trigger.textContent = text;
      trigger.title = `${labels.zoom} ${text}`;
      trigger.setAttribute("aria-label", trigger.title);
      status.textContent = text;
    }
    trigger.disabled = editor.disabled;
  };
  const stopView = drawing.onChange((change) => {
    if (change.view) sync();
  });
  const stop = editor.watch(sync);

  container.append(element);
  return {
    element,
    trigger,
    destroy() {
      stopView();
      stop();
      element.remove();
    },
  };
}
