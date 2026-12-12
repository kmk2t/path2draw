import { describe, expect, it } from "vitest";
import { around, button, drag, fire, frames, isWhite } from "../../testing/page.ts";
import { blue, openSelectionPage, orange, RECTANGLE } from "../../testing/selection-page.ts";
import html from "./index.html?raw";

describe("the page selection", () => {
  it("outlines the pressed shape, the outline follows the drag, and it goes when nothing is pressed", async () => {
    const { canvas } = await openSelectionPage(html, () => import("./main.ts"));
    const { left, inside } = RECTANGLE;
    const by = 100;
    const leftMoved = [left[0] + by, left[1] + by] as const;
    const insideMoved = [inside[0] + by, inside[1] + by] as const;
    expect(around(canvas, ...inside).some(blue)).toBe(true);
    expect(around(canvas, ...left).some(orange)).toBe(false);

    fire(canvas, "pointerdown", ...inside);
    await frames();
    expect(around(canvas, ...left).some(orange)).toBe(true);
    expect(button("delete").disabled).toBe(false);

    fire(canvas, "pointermove", ...insideMoved);
    await frames();
    expect(around(canvas, ...leftMoved).some(orange)).toBe(true);
    expect(isWhite(canvas, ...left)).toBe(true);

    fire(canvas, "pointerup", ...insideMoved);
    await frames();
    expect(around(canvas, ...leftMoved).some(orange)).toBe(true);
    expect(around(canvas, ...insideMoved).some(blue)).toBe(true);

    const emptyPlace = [700, 100] as const;
    fire(canvas, "pointerdown", ...emptyPlace);
    fire(canvas, "pointerup", ...emptyPlace);
    await frames();
    expect(around(canvas, ...leftMoved).some(orange)).toBe(false);
    expect(around(canvas, ...insideMoved).some(blue)).toBe(true);
    expect(button("delete").disabled).toBe(true);
  });

  it("a drag that starts on a shape moves it, which is what the check of the example pages draws", async () => {
    const { canvas } = await openSelectionPage(html, () => import("./main.ts?second-visit"));
    const { left } = RECTANGLE;
    expect(around(canvas, ...left).some(blue)).toBe(true);
    await drag(canvas, [
      [150, 350],
      [300, 420],
    ]);
    expect(isWhite(canvas, ...left)).toBe(true);
  });
});
