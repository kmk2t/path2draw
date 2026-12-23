import { type Drawing, imageShape } from "path2draw";
import type { DrawingAppOptions } from "path2draw/ui";
import { expect } from "vitest";
import { frames, setup } from "./app-main-mount.ts";
import { RED } from "./convert-mount.ts";
import { paintedCanvas } from "./pictures.ts";
import { until } from "./wait.ts";

export const PANEL = /\/dist\/convert-[^/]*\.js/;
export const TRACING = /\/dist\/trace\.js/;
export const requestsOf = (file: RegExp) =>
  performance.getEntriesByType("resource").filter(({ name }) => file.test(name)).length;

export const twoSquares = () =>
  paintedCanvas(200, 120, (ctx) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 200, 120);
    ctx.fillStyle = RED;
    ctx.fillRect(20, 20, 60, 60);
    ctx.fillRect(120, 40, 60, 60);
  });

export const convertButtonIn = (root: ParentNode) =>
  root.querySelector<HTMLButtonElement>('button[aria-label="Convert to shapes"]');
export const panelIn = (root: ParentNode) => root.querySelector<HTMLElement>(".p2d-convert");
export const isOpenIn = (root: ParentNode) => panelIn(root)?.checkVisibility() === true;
export const statusIn = (root: ParentNode) =>
  panelIn(root)?.querySelector("[role=status]")?.textContent;

export async function appWithAnImage(options: DrawingAppOptions = {}, width = 1000) {
  const mounted = setup(options, width);
  const { drawing } = mounted.app;
  mounted.app.tool = "select";
  const [id] = drawing.update([await imageShape(twoSquares(), drawing)]) as [string];
  drawing.select([id]);
  await frames();
  const notice = () => mounted.part(".p2d-notice-box")?.textContent;
  return { ...mounted, drawing, id, notice };
}

export const convertIn = async (root: ParentNode) => {
  await until(() => statusIn(root) === "Shapes: 2");
  [...(panelIn(root)?.querySelectorAll("button") ?? [])].at(-1)?.click();
};

export function expectOneGroupThatUndoTurnsIntoTheImage(drawing: Drawing, id: string) {
  expect(drawing.shapes).toHaveLength(2);
  expect(new Set(drawing.shapes.map((shape) => shape.groups?.join())).size).toBe(1);
  drawing.undo();
  expect(drawing.shapes.map((shape) => [shape.id, shape.image !== undefined])).toEqual([
    [id, true],
  ]);
}
