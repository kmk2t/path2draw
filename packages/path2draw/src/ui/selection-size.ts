import type { ShapeData, ShapeText } from "../index.ts";
import { textBox, textSizings, toolEnvOf } from "../pointer/internals.ts";
import { el } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { bindPopup, hidePopup, isPopupOpen } from "./popup.ts";
import { createSizeStepper, nextSize } from "./text-size.ts";
import type { Part } from "./toolbar.ts";

let panels = 0;

type Text = ShapeData & { readonly text: ShapeText };

const isText = (shape: ShapeData): shape is Text => !!shape.text;

const scaleOf = ({ transform }: ShapeData): number => {
  const [a, b, c, d] = transform ?? [1, 0, 0, 1];
  return Math.sqrt(Math.abs(a * d - b * c)) || 1;
};

/** The selected shapes when all of them are texts, and none otherwise. */
export function selectedTexts({ drawing }: Editor): readonly Text[] {
  const { shapes } = drawing.selection;
  return shapes.every(isText) ? shapes : [];
}

export interface SelectionSize extends Part {
  readonly isOpen: boolean;
  /** On which side of its button the panel opens: the one away from the text */
  openTowards(side: "above" | "below"): void;
}

/** Makes the button open the steps of the size of the selected texts. */
export function mountSelectionSize(
  container: HTMLElement,
  button: HTMLButtonElement,
  editor: Editor,
  canvas: HTMLCanvasElement,
  onToggle: () => void,
): SelectionSize {
  const { drawing, labels } = editor;
  let resized: ReadonlyMap<string, ShapeText> = new Map();
  const texts = () =>
    selectedTexts(editor).map((shape) => ({
      id: shape.id,
      scale: scaleOf(shape),
      text: resized.get(shape.id) ?? shape.text,
    }));

  const stepper = createSizeStepper(labels, {
    sizes: () => texts().map(({ text, scale }) => text.size * scale),
    step(direction) {
      if (editor.disabled) return;
      const next = texts().map(({ id, text, scale }) => {
        const shown = nextSize(text.size * scale, direction);
        return [id, { ...text, size: Number((shown / scale).toPrecision(12)) }] as const;
      });
      resized = new Map(next);
      toolEnvOf(drawing)?.holdDraft?.(
        next.map(([id, text]) => ({ op: "update", id, props: { text, d: textBox(text) } })),
      );
    },
    settle() {
      if (resized.size === 0) return;
      const stillSelected = texts();
      resized = new Map();
      toolEnvOf(drawing)?.holdDraft?.([]);
      const [first] = stillSelected;
      if (!first || editor.disabled) return;
      drawing.update(stillSelected.map(({ id, text }) => ({ id, text, d: textBox(text) })));
      const sizing = textSizings.get(canvas);
      if (sizing) sizing.size = first.text.size * first.scale;
    },
  });

  const panel = el("div", "p2d-root p2d-size-panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", labels.textSize);
  panel.append(stepper.element);
  container.append(panel);
  button.setAttribute("aria-haspopup", "dialog");
  bindPopup(button, panel, `p2d-size-${++panels}`, () =>
    panel.querySelector<HTMLElement>("button:last-of-type")?.focus({ preventScroll: true }),
  );
  const toggled = () => {
    if (!isPopupOpen(panel)) stepper.release();
    onToggle();
  };
  panel.addEventListener("toggle", toggled);

  const stop = editor.watch(() => {
    if (isPopupOpen(panel) && (editor.disabled || selectedTexts(editor).length === 0)) {
      hidePopup(panel);
    }
    stepper.sync();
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
      stepper.release();
      stop();
      panel.remove();
    },
  };
}
