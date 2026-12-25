import type { Editor } from "./editor.ts";
import { el } from "./el.ts";
import { mountRadios } from "./radios.ts";
import { shownStyle } from "./shown-style.ts";
import type { Part } from "./toolbar.ts";

export interface WidthsOptions {
  custom?: boolean;
}

export interface SelectedWidths {
  current(): number | undefined;
  off(): boolean;
}

const WIDEST = 40;
const text = (width: number) => String(Math.round(width * 10) / 10);

/**
 * Adds the line widths of the editor to the container: radio buttons, one for each width, that
 * show a short line of that width. Pressing one calls `editor.setWidth`, also when it is the current
 * width, so a selected shape is restyled again. While a shape is selected, the mark is on its
 * width (no mark if the list has no such width), not on the width of the next shape.
 */
export function mountWidths(
  container: HTMLElement,
  editor: Editor,
  options: WidthsOptions = {},
  selected?: SelectedWidths,
): Part {
  return mountRadios(container, editor, {
    kind: "widths",
    legend: editor.labels.widths,
    choices: editor.widths,
    isCurrent: (width) => width === (selected ? selected.current() : shownStyle(editor).width),
    off: selected?.off,
    pick: (width) => editor.setWidth(width),
    paint: (face, width) => face.style.setProperty("--p2d-line", String(width)),
    extra: options.custom
      ? (fieldset) => {
          const row = el("div", "p2d-width-custom");
          const input = el("input", "p2d-width-range");
          input.type = "range";
          input.min = "1";
          input.max = String(
            Math.max(WIDEST, Math.ceil(2 * Math.max(0, ...editor.widths.map((w) => w.value)))),
          );
          input.step = "1";
          input.title = editor.labels.customLineWidth;
          input.setAttribute("aria-label", editor.labels.customLineWidth);
          const sample = el("span", "p2d-width-sample");
          sample.setAttribute("aria-hidden", "true");
          const value = el("output", "p2d-width-value");
          row.append(input, sample, value);
          fieldset.append(row);

          const show = (width: number) => {
            sample.style.setProperty("--p2d-line", String(width));
            value.textContent = text(width);
          };
          const pick = () => editor.setWidth(Number(input.value));
          input.addEventListener("input", () => {
            show(Number(input.value));
            if (editor.drawing.selection.ids.length === 0) pick();
          });
          input.addEventListener("change", pick);
          return () => {
            const { width } = shownStyle(editor);
            if (width === undefined) return;
            if (Number(input.value) !== Math.round(width)) input.value = String(width);
            show(width);
          };
        }
      : undefined,
  });
}
