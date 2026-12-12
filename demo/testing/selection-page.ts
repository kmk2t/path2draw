// The page of the selection example in a test: where its shapes are, how they look, and what a user does.
import { $, type around, fire, frames, openPage } from "./page.ts";

type Rgba = ReturnType<typeof around>[number];
export const blue = ([r, , b]: Rgba) => b > 150 && r < 100;
export const green = ([r, g, b]: Rgba) => g > 130 && r < 100 && b < 140;
export const red = ([r, g, b]: Rgba) => r > 180 && g < 80 && b < 80;
export const orange = ([r, g, b]: Rgba) => r > 200 && g > 70 && g < 140 && b < 60;

/** Points of the two shapes of the page, in drawing units. */
export const RECTANGLE = { left: [80, 350], inside: [150, 350] } as const;
export const CIRCLE = [560, 380] as const;

/** Opens the page (`html` is its `index.html?raw`) and runs its script with `load`. */
export async function openSelectionPage(html: string, load: () => Promise<unknown>) {
  const canvas = openPage(html) as HTMLCanvasElement;
  await load();
  await frames();
  const press = async (x: number, y: number) => {
    fire(canvas, "pointerdown", x, y);
    fire(canvas, "pointerup", x, y);
    await frames();
  };
  const color = $<HTMLInputElement>("#color");
  const recolor = async (value: string) => {
    color.value = value;
    color.dispatchEvent(new Event("input"));
    await frames();
  };
  return { canvas, press, color, recolor };
}
