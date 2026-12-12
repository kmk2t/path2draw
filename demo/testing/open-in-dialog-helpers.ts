// Helpers of the tests of the page open-in-dialog: they open the dialog through the public entry.
import { type DrawingAppDialogOptions, openDrawingAppDialog } from "path2draw/ui";
import { expect } from "vitest";
import { page } from "vitest/browser";
import { drawLine } from "./app-pages.ts";
import "./page.ts";
import { later } from "./ui.ts";

export { drawLine };

export const dialogs = () => [...document.querySelectorAll<HTMLDialogElement>("dialog.p2d-dialog")];
export const isClosed = () => dialogs().length === 0;

export function theDialog(): HTMLDialogElement {
  const [dialog, ...more] = dialogs();
  expect(more).toHaveLength(0);
  if (!dialog) throw new Error("no dialog is open");
  return dialog;
}

/** Opens the dialog, ends its opening animation (the box is measured where it ends), and closes it after the test. */
export async function open(options: DrawingAppDialogOptions = {}) {
  const result = openDrawingAppDialog(options);
  const dialog = theDialog();
  for (const animation of dialog.getAnimations()) animation.finish();
  const canvas = dialog.querySelector<HTMLCanvasElement>(".p2d-app-canvas") as HTMLCanvasElement;
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  const bar = (name: "cancel" | "done") =>
    dialog.querySelector<HTMLButtonElement>(`.p2d-dialog-${name}`) as HTMLButtonElement;
  later(() => {
    if (dialog.isConnected) bar("cancel").click();
  });
  return { result, dialog, canvas, cancel: bar("cancel"), done: bar("done") };
}

/** The number of shapes in the list of the app in the dialog. */
export const shapes = (dialog: HTMLDialogElement) =>
  dialog.querySelectorAll(".p2d-layer-row").length;

/** A button of the page, fixed at `style`. */
export function pageButton(text: string, style: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.textContent = text;
  b.style.cssText = `position:fixed;${style}`;
  document.body.append(b);
  later(() => b.remove());
  return b;
}

/** The window of the example pages. */
export const WINDOW = { width: 1280, height: 800 };
export const resetViewport = () => page.viewport(WINDOW.width, WINDOW.height);
