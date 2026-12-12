import { describe, expect, it } from "vitest";
import { drawAcross } from "../../testing/app-pages.ts";
import { appCanvas, fire, frames, openPage, pixel, shapesIn } from "../../testing/page.ts";
import html from "./index.html?raw";

const KEY = "path2draw-example-save-and-restore";
const WHOLE = { width: 1, height: 1 };
const darkAt = (canvas: HTMLCanvasElement, fx: number, fy: number) => {
  const [r, g, b] = pixel(canvas, fx, fy);
  return r < 160 && g < 160 && b < 160;
};

describe("the page save-and-restore", () => {
  it("the first visit starts blank and saves; the next visit starts from what was saved", async () => {
    openPage(html);
    await import("./main.ts");
    await frames();
    const status = document.querySelector("#status") as HTMLElement;
    expect(status.textContent).toBe("Nothing saved yet.");
    let canvas = appCanvas();
    expect(darkAt(canvas, 0.5, 0.5)).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();

    // nothing is saved in the middle of a stroke
    fire(canvas, "pointerdown", 0.25, 0.5, {}, WHOLE);
    fire(canvas, "pointermove", 0.5, 0.5, {}, WHOLE);
    expect(localStorage.getItem(KEY)).toBeNull();
    fire(canvas, "pointermove", 0.75, 0.5, {}, WHOLE);
    fire(canvas, "pointerup", 0.75, 0.5, {}, WHOLE);
    await frames();
    const saved = localStorage.getItem(KEY) ?? "";
    expect(shapesIn(saved)).toBe(1);
    expect(status.textContent).toMatch(/^Saved at /);

    openPage(html);
    await import("./main.ts?second-visit");
    await frames();
    expect(document.querySelector("#status")?.textContent).toBe("Restored the saved drawing.");
    canvas = appCanvas();
    expect(darkAt(canvas, 0.5, 0.5)).toBe(true);
    expect(localStorage.getItem(KEY)).toBe(saved);

    await drawAcross(canvas, 0.8);
    expect(darkAt(canvas, 0.5, 0.8)).toBe(true);
    const savedAgain = localStorage.getItem(KEY) ?? "";
    expect(shapesIn(savedAgain)).toBe(2);
    expect(JSON.parse(savedAgain).shapes).toMatchObject(JSON.parse(saved).shapes);
  });
});
