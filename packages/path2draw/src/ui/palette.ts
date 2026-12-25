import { sameColor } from "./color.ts";
import { createColorControl } from "./color-control.ts";
import type { Editor } from "./editor.ts";
import { el } from "./el.ts";
import { mountRadios } from "./radios.ts";
import { coloredShape, setSwatch, shownStyle } from "./shown-style.ts";
import type { Part } from "./toolbar.ts";

/**
 * The options of {@link mountPalette}.
 */
export interface PaletteOptions {
  /**
   * True adds a swatch with a rainbow ring after the colors: it opens the color picker of the
   * browser, so anyone can pick any color. While the picker is open, the next line follows the
   * color under the pointer; a selected shape is recolored once, when the picker gives its color,
   * so that it is one step of Undo. The default is false.
   */
  custom?: boolean;
  /**
   * True adds a toggle between the line color and the fill color, and a swatch for no fill while
   * the fill color is chosen. The default is false.
   */
  fill?: boolean;
}

export interface Palette extends Part {
  setTarget(target: "stroke" | "fill"): void;
}

export interface SelectionPaletteMode {
  readonly advanced: boolean;
}

export interface SelectionPalette extends Palette {
  retargetToSelection(): void;
}

const FIRST_CUSTOM_COLOR = "#7048e8";
let palettes = 0;

/**
 * Adds the colors of the editor to the container: round swatches that are radio buttons, one for
 * each color. Pressing one calls `editor.setColor` (or `editor.setFill` when target is `"fill"`),
 * also when it is the current color, so a selected shape is recolored again. While a shape is
 * selected, the mark is on its color (no mark if the list has no such color), not on the color of
 * the next shape.
 */
export function mountPalette(
  container: HTMLElement,
  editor: Editor,
  options: PaletteOptions = {},
): Palette {
  return createPalette(container, editor, options);
}

export function createPalette(
  container: HTMLElement,
  editor: Editor,
  options: PaletteOptions,
  selected?: SelectionPaletteMode,
): SelectionPalette {
  const id = ++palettes;
  let target: "stroke" | "fill" = "stroke";
  const colored = () => editor.drawing.selection.shapes.filter((shape) => !shape.image);
  const lines = () => colored().filter((shape) => !shape.text);
  const onlyTexts = () => !!selected && colored().length > 0 && lines().length === 0;
  let aimedAt: string | undefined;
  const currentTarget = () => {
    if (!selected) return target;
    const ids = editor.drawing.selection.ids.join(" ");
    if (ids !== aimedAt) {
      aimedAt = ids;
      const first = coloredShape(editor);
      target = first?.text || first?.style.fillStyle !== undefined ? "fill" : "stroke";
    }
    return onlyTexts() ? "fill" : target;
  };
  const activeColor = () => {
    const to = currentTarget();
    if (!selected) {
      const s = shownStyle(editor);
      return to === "fill" ? s.fill : s.color;
    }
    const [first, ...rest] = colored().map((shape) =>
      shape.text || to === "fill" ? shape.style.fillStyle : shape.style.strokeStyle,
    );
    return rest.every((color) => sameColor(color, first)) ? first : undefined;
  };
  const noColor = () => {
    const key = currentTarget() === "fill" ? "fillStyle" : "strokeStyle";
    if (!selected) {
      const { color, fill } = shownStyle(editor);
      return {
        shown: key === "fillStyle",
        checked: fill === undefined,
        disabled: editor.drawing.selection.ids.length > 0 && color === undefined,
      };
    }
    const other = key === "fillStyle" ? "strokeStyle" : "fillStyle";
    const taking = key === "fillStyle" ? colored() : lines();
    return {
      shown: true,
      checked: taking.every((shape) => shape.style[key] === undefined),
      disabled:
        lines().length === 0 ||
        lines().some((shape) => shape.style[key] !== undefined && shape.style[other] === undefined),
    };
  };
  const takeColorAway = () => {
    if (currentTarget() === "fill") editor.setFill(null);
    else if (!editor.disabled) {
      editor.drawing.update(
        lines().map((shape) => ({ id: shape.id, style: { strokeStyle: undefined } })),
      );
    }
  };
  const applyColor = (color: string, live = false) => {
    if (currentTarget() === "fill") editor.setFill(color, { live });
    else editor.setColor(color, { live });
  };

  let colorControl: ReturnType<typeof createColorControl> | undefined;
  let syncExtra: () => void = () => {};
  let root: HTMLElement | undefined;

  const part = mountRadios(container, editor, {
    kind: "palette",
    legend: editor.labels.colors,
    choices: editor.colors,
    isCurrent: (color) => sameColor(color, activeColor()),
    pick: applyColor,
    paint: (face, color) => face.style.setProperty("--p2d-swatch", color),
    extra:
      options.custom || options.fill
        ? (fieldset) => {
            const legend = fieldset.firstElementChild as HTMLElement;
            const groupName =
              fieldset.querySelector<HTMLInputElement>("input[type=radio]")?.name ??
              `p2d-palette-${id}`;

            let noneLabel: HTMLLabelElement | undefined;
            let noneInput: HTMLInputElement | undefined;
            let targetButtons:
              | { kind: "stroke" | "fill"; btn: HTMLButtonElement; chip: HTMLSpanElement }[]
              | undefined;

            if (options.fill) {
              fieldset.className = "p2d-palette-swatches";
              root = el("div", "p2d-root p2d-palette");
              root.dataset.hasTarget = "true";

              const targetGroup = el("div", "p2d-paint-target");
              targetGroup.setAttribute("role", "radiogroup");
              targetGroup.setAttribute("aria-label", editor.labels.paintTarget);

              targetButtons = (["stroke", "fill"] as const).map((kind) => {
                const btn = el("button", "p2d-button p2d-target");
                btn.type = "button";
                btn.dataset.target = kind;
                btn.setAttribute("role", "radio");
                const chip = el("span", `p2d-target-swatch p2d-target-${kind}`);
                chip.setAttribute("aria-hidden", "true");
                const text = el(
                  "span",
                  undefined,
                  kind === "stroke" ? editor.labels.lineColor : editor.labels.fill,
                );
                btn.append(chip, text);
                targetGroup.append(btn);
                return { kind, btn, chip };
              });

              noneLabel = el("label", "p2d-chip p2d-chip-none");
              noneLabel.title = editor.labels.none;
              noneInput = el("input", "p2d-radio");
              noneInput.type = "radio";
              noneInput.name = groupName;
              noneInput.value = "";
              noneInput.setAttribute("aria-label", editor.labels.none);
              const noneFace = el("span", "p2d-chip-face p2d-none-face");
              noneLabel.append(noneInput, noneFace);

              noneInput.addEventListener("click", () => {
                takeColorAway();
                syncExtra();
              });
              targetGroup.addEventListener("click", (event) => {
                if (editor.disabled) return;
                const btn =
                  event.target instanceof Element ? event.target.closest(".p2d-target") : null;
                const entry = targetButtons?.find((b) => b.btn === btn);
                if (!entry || entry.kind === currentTarget()) return;
                target = entry.kind;
                syncExtra();
              });
              targetGroup.addEventListener("keydown", (event) => {
                if (
                  editor.disabled ||
                  onlyTexts() ||
                  !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
                ) {
                  return;
                }
                event.preventDefault();
                target = target === "stroke" ? "fill" : "stroke";
                syncExtra();
                targetButtons?.find((b) => b.kind === target)?.btn.focus();
              });

              root.append(targetGroup);
            }

            if (options.custom) {
              colorControl = createColorControl({
                id: `p2d-palette-custom-${id}`,
                label: editor.labels.customColor,
                labels: editor.labels,
                mode: "compact",
                editor,
                advanced: selected?.advanced,
                onInput: (color) => {
                  if (editor.drawing.selection.ids.length === 0) applyColor(color, true);
                },
                onCommit: (color) => applyColor(color),
              });
              fieldset.append(colorControl.element);
            }

            const sync = () => {
              const style = shownStyle(editor);
              const to = currentTarget();
              const active = activeColor();
              if (targetButtons && noneLabel && noneInput) {
                for (const { kind, btn, chip } of targetButtons) {
                  const isCurrent = kind === to;
                  btn.hidden = kind === "stroke" && onlyTexts();
                  btn.disabled = editor.disabled;
                  btn.tabIndex = isCurrent ? 0 : -1;
                  btn.setAttribute("aria-checked", String(isCurrent));
                  setSwatch(
                    chip,
                    kind === "stroke" ? "--p2d-swatch" : "--p2d-fill",
                    kind === "stroke" ? style.color : style.fill,
                  );
                }
                const none = noColor();
                if (none.shown) {
                  if (!noneLabel.parentElement) legend.after(noneLabel);
                  noneInput.disabled = editor.disabled || none.disabled;
                  noneInput.checked = none.checked;
                  noneLabel.title =
                    selected && none.disabled ? editor.labels.needStrokeOrFill : editor.labels.none;
                } else {
                  noneLabel.remove();
                }
              }
              if (colorControl) {
                const listed = editor.colors.some((c) => sameColor(c.value, active));
                colorControl.sync(
                  active !== undefined && !listed ? active : undefined,
                  FIRST_CUSTOM_COLOR,
                  editor.disabled,
                  active,
                );
              }
            };

            syncExtra = () => {
              const active = activeColor();
              for (const radio of fieldset.querySelectorAll<HTMLInputElement>(
                "input[type=radio]:not([value=''])",
              )) {
                radio.checked = sameColor(radio.value, active);
              }
              sync();
            };

            return sync;
          }
        : undefined,
  });

  const setTarget = (next: "stroke" | "fill") => {
    target = next;
    syncExtra();
  };
  const retargetToSelection = () => {
    aimedAt = undefined;
    syncExtra();
  };
  if (!root) return { ...part, setTarget, retargetToSelection };
  root.append(part.element);
  container.append(root);
  return {
    element: root,
    setTarget,
    retargetToSelection,
    destroy() {
      part.destroy();
      colorControl?.destroy();
      root?.remove();
    },
  };
}
