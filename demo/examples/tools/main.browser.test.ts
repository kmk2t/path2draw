import { describe, expect, it } from "vitest";
import { button, drag, fire, frames, isDark, isWhite, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

const TOOLS = [
  "pen",
  "line",
  "polyline",
  "rect",
  "round",
  "ellipse",
  "eraser",
  "part",
  "move",
  "edit",
  "none",
];
const pressed = () =>
  TOOLS.filter((id) => button(`tool-${id}`).getAttribute("aria-pressed") === "true");

describe("the page tools", () => {
  it("every button sets its tool, and the tool draws; none leaves the canvas alone", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await frames();
    expect(pressed()).toEqual(["pen"]);
    // The rectangle the page starts with, with its fill
    expect(isDark(canvas, 170, 70)).toBe(true);

    await drag(canvas, [
      [100, 300],
      [300, 300],
    ]);
    expect(isDark(canvas, 200, 300)).toBe(true);

    button("tool-line").click();
    expect(pressed()).toEqual(["line"]);
    await drag(canvas, [
      [100, 350],
      [300, 450],
    ]);
    expect(isDark(canvas, 200, 400)).toBe(true);

    for (const id of ["rect", "round", "ellipse"]) {
      button(`tool-${id}`).click();
      expect(pressed()).toEqual([id]);
    }
    await drag(canvas, [
      [400, 300],
      [600, 400],
    ]);
    // the ellipse: the left and the right of its outline, not its corner
    expect(isDark(canvas, 400, 350)).toBe(true);
    expect(isDark(canvas, 400, 300)).toBe(false);

    button("tool-polyline").click();
    for (const [x, y] of [
      [400, 100],
      [600, 100],
      [600, 100],
    ] as const) {
      fire(canvas, "pointerdown", x, y);
      fire(canvas, "pointerup", x, y);
    }
    await frames();
    expect(isDark(canvas, 500, 100)).toBe(true);

    button("tool-eraser").click();
    await drag(canvas, [
      [165, 60],
      [175, 80],
    ]);
    expect(isWhite(canvas, 170, 70)).toBe(true);
    expect(isDark(canvas, 200, 300)).toBe(true);

    button("tool-part").click();
    await drag(canvas, [
      [195, 295],
      [205, 305],
    ]);
    expect(isWhite(canvas, 200, 300)).toBe(true);

    button("tool-edit").click();
    expect(pressed()).toEqual(["edit"]);
    button("tool-move").click();
    await drag(canvas, [
      [200, 400],
      [200, 500],
    ]);
    expect(isWhite(canvas, 200, 400)).toBe(true);
    expect(isDark(canvas, 200, 500)).toBe(true);

    button("tool-none").click();
    expect(pressed()).toEqual(["none"]);
    await drag(canvas, [
      [100, 550],
      [300, 550],
    ]);
    expect(isWhite(canvas, 200, 550)).toBe(true);

    // Undo takes the last change away, and is disabled when there is none
    expect(button("undo").disabled).toBe(false);
    button("undo").click();
    await frames();
    expect(isWhite(canvas, 200, 500)).toBe(true);
    expect(isDark(canvas, 200, 400)).toBe(true);
  });
});
