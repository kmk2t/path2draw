import { draw } from "path2draw";
import { describe, expect, it, onTestFinished } from "vitest";
import { $, around, button, frames, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

type Rgba = readonly [number, number, number, number];
const red = ([r, g, b, a]: Rgba) => r > 150 && g < 100 && b < 100 && a > 200;
const blue = ([r, , b, a]: Rgba) => r < 100 && b > 150 && a > 200;
const green = ([r, g, b, a]: Rgba) => r < 100 && g > 120 && b < 100 && a > 200;

/** Double-clicks the canvas at a point of the drawing (800 by 600 units). */
function doubleClick(canvas: HTMLCanvasElement, x: number, y: number) {
  const rect = canvas.getBoundingClientRect();
  canvas.dispatchEvent(
    new MouseEvent("dblclick", {
      bubbles: true,
      clientX: rect.left + x * (rect.width / 800),
      clientY: rect.top + y * (rect.height / 600),
    }),
  );
}

describe("the page paths", () => {
  it("shows the shapes, tells about the top one, and a double click removes the top shape", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await frames();
    // (260, 120) is on the red ring and inside the blue triangle
    expect(around(canvas, 260, 120).some(red)).toBe(true);
    expect(around(canvas, 260, 120).some(blue)).toBe(true);
    expect($("#status").textContent).toBe(
      '2 shapes. The top one: style {"strokeStyle":"#c33","lineWidth":6}, moved by 0, 0.',
    );

    doubleClick(canvas, 260, 120);
    await frames();
    expect(around(canvas, 260, 120).some(blue)).toBe(true); // the ring is gone; the triangle shows
    expect(around(canvas, 260, 120).some(red)).toBe(false);
    expect($("#status").textContent).toMatch(
      /^1 shapes\. The top one: style \{"fillStyle":"#36c"\}/,
    );

    // Nothing is under the pointer: nothing is removed
    doubleClick(canvas, 700, 550);
    expect($("#status").textContent).toMatch(/^1 shapes/);

    button("undo").click();
    await frames();
    expect(around(canvas, 260, 120).some(red)).toBe(true);
    expect($("#status").textContent).toMatch(/^2 shapes/);
  });

  it("adds shapes from path data and from a function, and Clear is one undo step", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts?second-visit");
    button("add-triangle").click();
    button("add-circle").click();
    await frames();
    expect($("#status").textContent).toMatch(
      /^4 shapes\. The top one: style \{"strokeStyle":"#e8590c"/,
    );
    // The triangle of the page is at x = 550 to 670 (60 to 160 high), the circle of the page at x = 600
    expect(around(canvas, 610, 100).some(green)).toBe(true);

    button("clear").click();
    await frames();
    expect($("#status").textContent).toBe("No shapes.");
    expect(button("clear").disabled).toBe(true);
    button("undo").click();
    await frames();
    expect($("#status").textContent).toMatch(/^4 shapes/);
    expect(button("clear").disabled).toBe(false);
  });
});

describe("the shapes of a drawing", () => {
  function newDrawing() {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:800px;height:600px";
    document.body.append(canvas);
    const drawing = draw(canvas, { width: 800, height: 600, background: "#fff", maxPixelRatio: 1 });
    onTestFinished(() => drawing.destroy());
    return { canvas, drawing };
  }

  it("add gives the Path2D of the shape, paths lists them bottom to top, and get tells how a shape is painted", () => {
    const { drawing } = newDrawing();
    const triangle = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    const circle = drawing.add((path) => path.arc(50, 50, 20, 0, Math.PI * 2), {
      strokeStyle: "#c33",
      lineWidth: 3,
    });
    expect(triangle).toBeInstanceOf(Path2D);
    expect(drawing.paths).toEqual([triangle, circle]);
    expect(drawing.get(circle)?.style).toEqual({ strokeStyle: "#c33", lineWidth: 3 });
    expect(drawing.get(circle)?.transform.isIdentity).toBe(true);
    expect(drawing.get(triangle)?.d).toMatch(/^M10 10L90 10L50 80Z?/);
  });

  it("pathAt finds the topmost shape, and remove and undo keep the same Path2D", () => {
    const { drawing } = newDrawing();
    const triangle = drawing.add("M10 10L90 10L50 80Z", { fillStyle: "#36c" });
    const circle = drawing.add((path) => path.arc(50, 50, 20, 0, Math.PI * 2), {
      strokeStyle: "#c33",
      lineWidth: 3,
    });
    expect(drawing.pathAt(50, 30)).toBe(circle);
    expect(drawing.pathAt(15, 12)).toBe(triangle);
    expect(drawing.pathAt(300, 300)).toBeUndefined();

    expect(drawing.remove(triangle)).toBe(true);
    expect(drawing.remove(triangle)).toBe(false); // it is not in the drawing any more
    expect(drawing.paths).toEqual([circle]);
    drawing.undo();
    expect(drawing.paths).toEqual([triangle, circle]);

    drawing.clear();
    expect(drawing.paths).toEqual([]);
    drawing.undo(); // both are back, as the same Path2D objects
    expect(drawing.paths).toEqual([triangle, circle]);
    expect(drawing.paths.includes(circle)).toBe(true);
  });

  it("takes path data or a function, and refuses a Path2D", () => {
    const { drawing } = newDrawing();
    expect(() => drawing.add(new Path2D("M0 0L1 1") as unknown as string)).toThrow(TypeError);
    expect(drawing.paths).toEqual([]);
  });
});
