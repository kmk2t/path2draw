import type { DrawingAppOptions } from "path2draw/ui";
import { userEvent } from "vitest/browser";
import { mountAppWithLayers } from "./app-layers-mount.ts";

export function setup(options: DrawingAppOptions = {}) {
  const parts = mountAppWithLayers(options);
  const { drawing, root } = parts;
  const [line, rect] = ["line", "rect"];
  drawing.update([
    { id: line, d: "M10 10L100 100", style: { strokeStyle: "#e03131", lineWidth: 5 } },
    {
      id: rect,
      d: "M200 200L300 200L300 300L200 300Z",
      style: { strokeStyle: "#1c7ed6", fillStyle: "#ffd43b", lineWidth: 2 },
    },
  ]);
  const part = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector) as T;
  const inspector = () => part<HTMLFieldSetElement>(".p2d-inspector");
  const colors = () => part<HTMLElement>(".p2d-inspector .p2d-palette");
  const target = (name: "stroke" | "fill") =>
    colors().querySelector<HTMLButtonElement>(
      `.p2d-target[data-target="${name}"]`,
    ) as HTMLButtonElement;
  const chip = (name: string) =>
    colors().querySelector<HTMLInputElement>(`label[title="${name}"] input`) as HTMLInputElement;
  const none = () =>
    colors().querySelector<HTMLInputElement>('input[value=""]') as HTMLInputElement;
  const custom = () =>
    colors().querySelector<HTMLInputElement>(".p2d-custom-color") as HTMLInputElement;
  const hex = () =>
    colors().querySelector<HTMLInputElement>(
      '.p2d-color-more input[type="text"]',
    ) as HTMLInputElement;
  const picked = () => colors().querySelector<HTMLInputElement>("input[type=radio]:checked")?.value;
  const opacity = () =>
    part<HTMLInputElement>(".p2d-inspector > .p2d-inspector-row > [type=range]");
  const width = () => part<HTMLInputElement>(".p2d-inspector > .p2d-inspector-row > [type=number]");
  const details = () => part<HTMLDetailsElement>('.p2d-inspector details[data-section="path"]');
  const styleDetails = () =>
    part<HTMLDetailsElement>('.p2d-inspector details[data-section="style"]');
  const geometry = () =>
    part<HTMLDetailsElement>('.p2d-inspector details[data-section="geometry"]');
  const dash = () => styleDetails().querySelector<HTMLSelectElement>("select") as HTMLSelectElement;
  const dashText = () =>
    styleDetails().querySelector<HTMLInputElement>("input:not([type])") as HTMLInputElement;
  const numberOf = (key: string) =>
    styleDetails().querySelector<HTMLInputElement>(`input[id$="-${key}"]`) as HTMLInputElement;
  const radio = (key: string, value: string) =>
    styleDetails().querySelector<HTMLInputElement>(
      `[role="radiogroup"][aria-labelledby$="-${key}"] input[value="${value}"]`,
    ) as HTMLInputElement;
  const checkedOf = (key: string) =>
    styleDetails().querySelector<HTMLInputElement>(
      `[role="radiogroup"][aria-labelledby$="-${key}"] input:checked`,
    )?.value;
  const textarea = () => part<HTMLTextAreaElement>(".p2d-inspector textarea");
  const button = (name: string) =>
    [...details().querySelectorAll("button")].find(
      (b) => b.textContent === name,
    ) as HTMLButtonElement;
  return {
    ...parts,
    line,
    rect,
    part,
    inspector,
    colors,
    target,
    chip,
    none,
    custom,
    hex,
    picked,
    opacity,
    width,
    details,
    styleDetails,
    geometry,
    dash,
    dashText,
    numberOf,
    radio,
    checkedOf,
    textarea,
    button,
  };
}

export const TYPING_TEST_TIMEOUT_MS = 30_000;

export const errorOf = (field: HTMLElement) =>
  document.getElementById(field.getAttribute("aria-describedby") ?? "")?.textContent;

export async function typeInto(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  await userEvent.clear(field);
  await userEvent.type(field, text);
}

export function fire(
  input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  value: string,
  ...types: string[]
) {
  input.value = value;
  for (const type of types) input.dispatchEvent(new Event(type, { bubbles: true }));
}
