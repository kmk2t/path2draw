import { createCaption } from "./buttons.ts";
import { el } from "./el.ts";
import { setSwatch, shownStyle } from "./shown-style.ts";
import type { StartedEditor } from "./started-editor.ts";
import type { Part } from "./toolbar.ts";

export interface PaintButton extends Part {
  readonly element: HTMLButtonElement;
}

/**
 * Adds one button to the container that shows the line color and the fill color in use (those of
 * the selected shape while there is one; the width in an app with no colors). `mountPaintPanel`
 * gives it the panel it opens.
 */
export function mountPaintButton(container: HTMLElement, editor: StartedEditor): PaintButton {
  const { labels } = editor;
  const button = el("button", "p2d-button p2d-paint-button");
  button.type = "button";
  button.title = labels.paint;
  button.setAttribute("aria-label", labels.paint);
  button.setAttribute("aria-haspopup", "dialog");
  const dot = el("span", "p2d-paint-dot");
  const fillDot = el("span", "p2d-paint-fill");
  const bar = el("span", "p2d-paint-bar");
  if (editor.colors.length > 0) {
    button.append(dot, fillDot, createCaption(labels.paint, labels.paintCaption));
  } else button.append(bar, createCaption(labels.paint, labels.widths));

  container.append(button);

  const stop = editor.watch(() => {
    button.disabled = editor.disabled;
    const { color, fill, width } = shownStyle(editor);
    setSwatch(dot, "--p2d-swatch", color);
    setSwatch(fillDot, "--p2d-fill", fill);
    bar.style.setProperty("--p2d-line", String(width ?? 0));
  });

  return {
    element: button,
    destroy() {
      stop();
      button.remove();
    },
  };
}
