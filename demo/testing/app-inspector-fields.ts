// The fields of the details of the selected shape in the app of path2draw/ui, for the tests of the page app-inspector.
import type { DrawingAppOptions } from "path2draw/ui";
import { userEvent } from "vitest/browser";
import { mountApp } from "./app-layers-mount.ts";

/** An app with two shapes: a red line and a rectangle with a yellow fill. Nothing is selected. */
export function setup(options: DrawingAppOptions = {}) {
  const parts = mountApp(options);
  const { drawing, root } = parts;
  const line = drawing.add("M10 10L100 100", { strokeStyle: "#e03131", lineWidth: 5 });
  const rect = drawing.add("M200 200L300 200L300 300L200 300Z", {
    strokeStyle: "#1c7ed6",
    fillStyle: "#ffd43b",
    lineWidth: 2,
  });
  const part = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector) as T;
  const inspector = () => part<HTMLFieldSetElement>(".p2d-inspector");
  const rows = () => [...inspector().querySelectorAll<HTMLElement>(".p2d-inspector-row")];
  const row = (i: number) => rows()[i] as HTMLElement;
  const swatch = (i: number) =>
    row(i).querySelector<HTMLInputElement>('input[type="color"]') as HTMLInputElement;
  const text = (i: number) =>
    row(i).querySelector<HTMLInputElement>("input:not([type])") as HTMLInputElement;
  const noneOf = (i: number) =>
    row(i).querySelector<HTMLInputElement>('input[type="checkbox"]') as HTMLInputElement;
  const none = () => noneOf(1);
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
    swatch,
    text,
    none,
    noneOf,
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

export const FIELD_CHECK_WAIT = { timeout: 10_000 };
export const TYPING_TEST_TIMEOUT_MS = 30_000;

/** The message that a field with `aria-invalid` points to. */
export const errorOf = (field: HTMLElement) =>
  document.getElementById(field.getAttribute("aria-describedby") ?? "")?.textContent;

export async function typeInto(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  await userEvent.clear(field);
  await userEvent.type(field, text);
}

/** Sets a field the way a change of it does, without typing. */
export function fire(
  input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  value: string,
  ...types: string[]
) {
  input.value = value;
  for (const type of types) input.dispatchEvent(new Event(type, { bubbles: true }));
}
