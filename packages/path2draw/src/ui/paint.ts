import { createCaption } from "./buttons.ts";
import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { bindPopup } from "./popup.ts";
import { setSwatch, shownStyle } from "./radios.ts";
import type { Part } from "./toolbar.ts";

let paints = 0;

/**
 * Adds one button to the container that shows the line color and the fill color in use (those of
 * the selected shape while there is one; the width in an app with no colors) and opens a panel
 * next to it. The panel is empty: mount the colors and the widths into `panel`. It closes on Escape
 * and on a press outside, and stays open while colors and widths are picked. Opening it moves the
 * focus to the color or width that is picked.
 */
export function mountPaintButton(
  container: HTMLElement,
  editor: Editor,
): Part & { readonly panel: HTMLElement } {
  const { labels } = editor;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "p2d-button p2d-paint-button";
  button.title = labels.paint;
  button.setAttribute("aria-label", labels.paint);
  button.setAttribute("aria-haspopup", "dialog");
  const dot = el("span", "p2d-paint-dot");
  const fillDot = el("span", "p2d-paint-fill");
  const bar = el("span", "p2d-paint-bar");
  if (editor.colors.length > 0) {
    button.append(dot, fillDot, createCaption(labels.paint, labels.paintCaption));
  } else button.append(bar, createCaption(labels.paint, labels.widths));

  const panel = el("div", "p2d-root p2d-paint-panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", labels.paint);
  container.append(button, panel);
  bindPopup(button, panel, `p2d-paint-${++paints}`, () => {
    const checked = [...panel.querySelectorAll<HTMLElement>("input:checked")].find(
      (el) => !el.closest(".p2d-paint-target"),
    );
    (checked ?? panel.querySelector<HTMLElement>("input"))?.focus();
  });

  const stop = editor.watch(() => {
    button.disabled = editor.disabled;
    const { color, fill, width } = shownStyle(editor);
    setSwatch(dot, "--p2d-swatch", color);
    setSwatch(fillDot, "--p2d-fill", fill);
    bar.style.setProperty("--p2d-line", String(width ?? 0));
  });

  return {
    element: button,
    panel,
    destroy() {
      stop();
      button.remove();
      panel.remove();
    },
  };
}
