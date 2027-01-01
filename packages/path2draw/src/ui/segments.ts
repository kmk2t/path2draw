import { el } from "./color-control.ts";
import { createSvgIcon, type SvgChild } from "./svg.ts";

export type SegChoice<V extends string> = readonly [value: V, name: string, icon?: SvgChild[]];

/** One of a few, as a row of radio buttons that look like one track, after its name. */
export function segments<V extends string>(
  id: string,
  label: string,
  choices: readonly SegChoice<V>[],
  onPick: (value: V) => void,
) {
  const name = el("span", "", label);
  name.id = id;
  const group = el("div", "p2d-seg");
  const radios = choices.map(([value, text, icon]) => {
    const item = el("label", "p2d-seg-item");
    const radio = el("input", "p2d-radio");
    radio.type = "radio";
    radio.name = id;
    radio.value = value;
    radio.onchange = () => onPick(value);
    const face = el("span", "p2d-seg-face");
    face.append(...(icon ? [createSvgIcon(...icon)] : []), text);
    item.append(radio, face);
    group.append(item);
    return radio;
  });
  const element = el("div", "p2d-inspector-row");
  element.append(name, group);
  element.setAttribute("role", "radiogroup");
  element.setAttribute("aria-labelledby", id);
  return {
    element,
    show(value: V | undefined, off = false) {
      for (const radio of radios) {
        radio.checked = radio.value === value;
        radio.disabled = off;
      }
    },
  };
}
