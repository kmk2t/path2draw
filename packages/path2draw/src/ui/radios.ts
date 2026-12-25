import type { Choice, Editor } from "./editor.ts";
import { el } from "./el.ts";
import type { Part } from "./toolbar.ts";

export interface RadioGroup<T> {
  kind: string;
  legend: string;
  choices: readonly Choice<T>[];
  isCurrent(value: T): boolean;
  pick(value: T): void;
  paint(face: HTMLElement, value: T): void;
  off?(): boolean;
  extra?(fieldset: HTMLFieldSetElement): () => void;
}

let groups = 0;

export function mountRadios<T>(container: HTMLElement, editor: Editor, group: RadioGroup<T>): Part {
  const name = `p2d-${group.kind}-${++groups}`;
  const fieldset = el("fieldset", `p2d-root p2d-${group.kind}`);

  fieldset.append(el("legend", "p2d-visually-hidden", group.legend));

  const radios = group.choices.map((choice) => {
    const label = el("label", "p2d-chip");
    label.title = choice.label;

    const radio = el("input", "p2d-radio");
    radio.type = "radio";
    radio.name = name;
    radio.value = String(choice.value);
    radio.setAttribute("aria-label", choice.label);

    const face = el("span", "p2d-chip-face");
    group.paint(face, choice.value);

    label.append(radio, face);
    fieldset.append(label);
    return radio;
  });
  const syncExtra = group.extra?.(fieldset);

  const sync = () => {
    fieldset.disabled = editor.disabled || !!group.off?.();
    group.choices.forEach((choice, i) => {
      (radios[i] as HTMLInputElement).checked = group.isCurrent(choice.value);
    });
    syncExtra?.();
  };

  fieldset.addEventListener("click", (event) => {
    const choice = group.choices[radios.indexOf(event.target as HTMLInputElement)];
    if (!choice) return;
    group.pick(choice.value);
    sync();
  });

  const stop = editor.watch(sync);
  container.append(fieldset);
  return {
    element: fieldset,
    destroy() {
      stop();
      fieldset.remove();
    },
  };
}
