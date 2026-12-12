// What the pointer does on a canvas of `draw`: which presses start a stroke, where it is, and how it ends.
import { draw, lineTool, penTool, type Tool } from "path2draw";
import { describe, expect, it } from "vitest";
import { frames } from "../../testing/page.ts";
import { inkAt, shapesOf } from "../../testing/pen-pixels.ts";
import { setupDrawing } from "../../testing/ui.ts";

// setupDrawing shows the 800 by 600 drawing at 400 by 300, from (20, 30): 2 drawing units per CSS pixel
const setup = (tool: Tool | null) =>
  setupDrawing((canvas, options) =>
    draw(canvas, { ...options, lineWidth: 8, color: "#e00000", tool }),
  );

function fire(
  canvas: HTMLCanvasElement,
  type: string,
  [x, y]: readonly [number, number],
  init: PointerEventInit = {},
): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    isPrimary: true,
    pointerType: "mouse",
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
    clientX: 20 + x / 2,
    clientY: 30 + y / 2,
    ...init,
  });
  canvas.dispatchEvent(event);
  return event;
}

describe("the pointer on a drawing", () => {
  it("a non-primary pointer or the right button does not start a line", () => {
    const { canvas, drawing } = setup(lineTool());
    fire(canvas, "pointerdown", [100, 100], { isPrimary: false });
    fire(canvas, "pointermove", [300, 100], { isPrimary: false });
    fire(canvas, "pointerup", [300, 100], { isPrimary: false });
    fire(canvas, "pointerdown", [100, 200], { button: 2, buttons: 2 });
    fire(canvas, "pointermove", [300, 200], { button: 2, buttons: 2 });
    fire(canvas, "pointerup", [300, 200], { button: 2 });
    expect(drawing.paths).toHaveLength(0);
  });

  it("gives the point in drawing units, also when the canvas is shown smaller", () => {
    const { canvas, drawing } = setup(lineTool());
    fire(canvas, "pointerdown", [120, 80]);
    fire(canvas, "pointermove", [520, 400]);
    fire(canvas, "pointerup", [520, 400]);
    expect(shapesOf(drawing)[0]?.d).toBe("M120 80L520 400");
  });

  it("only a pen reports pressure: it sets the line width", () => {
    const { canvas, drawing } = setup(penTool());
    const stroke = (init: PointerEventInit) => {
      fire(canvas, "pointerdown", [100, 100], init);
      fire(canvas, "pointermove", [300, 100], init);
      fire(canvas, "pointermove", [500, 100], init);
      fire(canvas, "pointerup", [500, 100], init);
    };
    stroke({ pointerType: "mouse", pressure: 0.7 });
    stroke({ pointerType: "pen", pressure: 0.7 });
    const [mouse, pen] = shapesOf(drawing).map((s) => s.style?.lineWidth as number);
    expect(mouse).toBe(8);
    expect(pen).not.toBe(8);
  });

  it("everything of getCoalescedEvents reaches the line", async () => {
    const { canvas, drawing } = setup(penTool());
    fire(canvas, "pointerdown", [100, 300]);
    const move = new PointerEvent("pointermove", {
      bubbles: true,
      pointerId: 1,
      isPrimary: true,
      clientX: 20 + 50,
      clientY: 30 + 150,
    });
    const at = ([x, y]: readonly [number, number]) =>
      new PointerEvent("pointermove", { pointerId: 1, clientX: 20 + x / 2, clientY: 30 + y / 2 });
    move.getCoalescedEvents = () => [at([200, 300]), at([400, 100]), at([600, 300])];
    canvas.dispatchEvent(move);
    fire(canvas, "pointerup", [600, 300]);
    expect(drawing.paths).toHaveLength(1);
    await frames();
    // the apex is on none of the points of the events themselves
    expect(inkAt(canvas, 400, 100, 6)).toBeGreaterThan(0);
  });

  it("pointercancel drops the line, and a pointerup after it adds nothing", () => {
    const { canvas, drawing } = setup(lineTool());
    fire(canvas, "pointerdown", [100, 100]);
    fire(canvas, "pointermove", [500, 100]);
    fire(canvas, "pointercancel", [500, 100]);
    fire(canvas, "pointerup", [500, 100]);
    expect(drawing.paths).toHaveLength(0);
    expect(drawing.canUndo).toBe(false);
    fire(canvas, "pointerdown", [100, 200]);
    fire(canvas, "pointerup", [500, 200]);
    expect(drawing.paths).toHaveLength(1);
  });

  it("pointerup ends the line", () => {
    const { canvas, drawing } = setup(lineTool());
    fire(canvas, "pointerdown", [100, 100]);
    fire(canvas, "pointermove", [500, 100]);
    expect(drawing.paths).toHaveLength(0);
    fire(canvas, "pointerup", [500, 100]);
    expect(drawing.paths).toHaveLength(1);
    fire(canvas, "pointermove", [700, 100]);
    fire(canvas, "pointerup", [700, 100]);
    expect(drawing.paths).toHaveLength(1);
  });

  it("with a tool, a press is taken (no scrolling, no context menu); with none, it is left to the page", () => {
    const { canvas, drawing } = setup(lineTool());
    expect(fire(canvas, "pointerdown", [100, 100]).defaultPrevented).toBe(true);
    const menu = new Event("contextmenu", { cancelable: true, bubbles: true });
    canvas.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    fire(canvas, "pointerup", [100, 100]);

    drawing.tool = null;
    const press = fire(canvas, "pointerdown", [100, 100]);
    fire(canvas, "pointerup", [300, 100]);
    expect(press.defaultPrevented).toBe(false);
    expect(drawing.paths).toHaveLength(0);
  });

  it("nothing is drawn after destroy", () => {
    const { canvas, drawing } = setup(lineTool());
    drawing.destroy();
    fire(canvas, "pointerdown", [100, 100]);
    fire(canvas, "pointermove", [500, 100]);
    fire(canvas, "pointerup", [500, 100]);
    expect(drawing.paths).toHaveLength(0);
  });
});
