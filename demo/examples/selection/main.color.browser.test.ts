import { describe, expect, it } from "vitest";
import { around, button, frames } from "../../testing/page.ts";
import {
  blue,
  CIRCLE,
  green,
  openSelectionPage,
  RECTANGLE,
  red,
} from "../../testing/selection-page.ts";
import html from "./index.html?raw";

describe("the page selection: recoloring", () => {
  it("the color input recolors the pressed shape only, and shows the color of the pressed shape", async () => {
    const { canvas, press, color, recolor } = await openSelectionPage(
      html,
      () => import("./main.ts"),
    );
    const { inside } = RECTANGLE;
    await recolor("#cc3333");
    expect(around(canvas, ...inside).some(blue)).toBe(true);
    expect(around(canvas, ...CIRCLE).some(red)).toBe(false);

    await press(...inside);
    expect(color.value).toBe("#3366cc");
    await recolor("#cc3333");
    expect(around(canvas, ...inside).every(red)).toBe(true);
    expect(around(canvas, ...CIRCLE).some(red)).toBe(false);

    await press(...CIRCLE);
    expect(color.value).toBe("#33aa66");
    await recolor("#cc3333");
    expect(around(canvas, ...CIRCLE).every(red)).toBe(true);
    expect(around(canvas, ...inside).every(red)).toBe(true);

    button("undo").click();
    await frames();
    expect(around(canvas, ...CIRCLE).some(green)).toBe(true);
    expect(around(canvas, ...inside).every(red)).toBe(true);
  });
});
