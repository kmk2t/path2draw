import { describe, expect, it } from "vitest";
import { drawLine } from "../../testing/app-pages.ts";
import { appCanvas, frames, openPage, shapesIn } from "../../testing/page.ts";
import html from "./index.html?raw";

const KEY = "path2draw-example-save-and-restore";

describe("the page save-and-restore", () => {
  it("saves after Undo and after Clear too", async () => {
    openPage(html);
    await import("./main.ts");
    const canvas = appCanvas();
    drawLine(canvas);
    drawLine(canvas, [0.2, 0.6], [0.6, 0.2]);
    await frames();
    expect(shapesIn(localStorage.getItem(KEY))).toBe(2);
    document.querySelector<HTMLButtonElement>('.p2d-history button[aria-label="Undo"]')?.click();
    expect(shapesIn(localStorage.getItem(KEY))).toBe(1);
    document
      .querySelector<HTMLButtonElement>('.p2d-history button[aria-label="Erase everything"]')
      ?.click();
    expect(shapesIn(localStorage.getItem(KEY))).toBe(0);
  });
});
