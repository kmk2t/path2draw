import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { dragOn, LINE, mountApp, press } from "../../testing/app-layers-mount.ts";
import { shapeOf } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

function onTheApp(options: DrawingAppOptions = {}) {
  const parts = mountApp(options);
  const { canvas, drawing, root } = parts;
  const select = () => {
    dragOn(canvas, LINE);
    const id = drawing.shapes[0]?.id as string;
    drawing.select([id]);
    return id;
  };
  // the numbers of the transform, the identity while it has none
  const matrix = (id: string) => shapeOf(drawing, id)?.transform ?? [1, 0, 0, 1, 0, 0];
  return { ...parts, target: root, select, matrix };
}

describe("the zoom keys", () => {
  it("+, = and - zoom by 1.25, 0 goes back to 1", () => {
    const { drawing, target } = onTheApp();
    expect(press(target, "+", { shiftKey: true }).defaultPrevented).toBe(true);
    expect(drawing.view.zoom).toBe(1.25);
    press(target, "=");
    expect(drawing.view.zoom).toBe(1.5625);
    press(target, "-");
    expect(drawing.view.zoom).toBe(1.25);
    press(target, "0");
    expect(drawing.view.zoom).toBe(1);
  });

  it("leaves Ctrl + 0 and Ctrl + plus to the browser", () => {
    const { drawing, target } = onTheApp();
    expect(press(target, "+", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press(target, "=", { metaKey: true }).defaultPrevented).toBe(false);
    expect(drawing.view.zoom).toBe(1);
  });

  it("do nothing in a text field, a text area or an editable element", () => {
    const { drawing, target } = onTheApp();
    const fields = [
      document.createElement("input"),
      document.createElement("textarea"),
      Object.assign(document.createElement("div"), { contentEditable: "true" }),
    ];
    for (const one of fields) {
      target.append(one);
      later(() => one.remove());
      for (const name of ["+", "-", "0", "[", "]", "ArrowRight"]) {
        expect(press(one, name).defaultPrevented).toBe(false);
      }
    }
    expect(drawing.view.zoom).toBe(1);
  });

  it("are left out with zoom: false", () => {
    const { drawing, target } = onTheApp({ zoom: false });
    expect(press(target, "+", { shiftKey: true }).defaultPrevented).toBe(false);
    expect(drawing.view.zoom).toBe(1);
  });
});

describe("the keys that resize and move the selected shape", () => {
  it("] and [ resize around the center as one undo step", () => {
    const { drawing, target, select, matrix } = onTheApp({ tool: "rect" });
    const id = select();
    const center = () => {
      const box = drawing.selection.bounds as DOMRectReadOnly;
      return [box.x + box.width / 2, box.y + box.height / 2] as const;
    };
    const [cx, cy] = center();
    const before = shapeOf(drawing, id)?.d;
    press(target, "]");
    expect(matrix(id)[0]).toBeCloseTo(1.1);
    const [nx, ny] = center();
    expect(Math.abs(nx - cx)).toBeLessThan(1);
    expect(Math.abs(ny - cy)).toBeLessThan(1);
    expect(shapeOf(drawing, id)?.d).toBe(before);
    press(target, "[");
    expect(matrix(id)[0]).toBeCloseTo(1);
    drawing.undo();
    drawing.undo();
    expect(shapeOf(drawing, id)?.transform).toBeUndefined();
    expect(drawing.shapes).toHaveLength(1);
  });

  it("one ] is one undo step", () => {
    const { drawing, target, select, matrix } = onTheApp();
    const id = select();
    press(target, "]");
    drawing.undo();
    expect(matrix(id)[0]).toBe(1);
    expect(drawing.shapes).toHaveLength(1);
  });

  it("does not shrink a shape under 4 units", () => {
    const { drawing, target, select, matrix } = onTheApp();
    const id = select();
    for (let i = 0; i < 100; i++) press(target, "[");
    const scale = matrix(id)[0];
    press(target, "[");
    expect(matrix(id)[0]).toBe(scale);
    expect(scale).toBeGreaterThan(0);
    expect(drawing.selection.bounds?.width).toBeGreaterThan(0);
  });

  it("the arrow keys move it 1 unit, and 10 with Shift, each as one undo step", () => {
    const { drawing, target, select, matrix } = onTheApp();
    const id = select();
    expect(press(target, "ArrowRight").defaultPrevented).toBe(true);
    expect(matrix(id)[4]).toBe(1);
    press(target, "ArrowDown", { shiftKey: true });
    expect(matrix(id)[5]).toBe(10);
    press(target, "ArrowLeft");
    press(target, "ArrowUp");
    expect(matrix(id)[4]).toBe(0);
    expect(matrix(id)[5]).toBe(9);
    drawing.undo();
    expect(matrix(id)[5]).toBe(10);
    drawing.undo();
    expect(matrix(id)[4]).toBe(1);
    drawing.undo();
    drawing.undo();
    expect(matrix(id)[4]).toBe(0);
    expect(matrix(id)[5]).toBe(0);
  });

  it("work with zoom: false too", () => {
    const { target, select, matrix } = onTheApp({ zoom: false });
    const id = select();
    press(target, "]");
    const e = matrix(id)[4];
    press(target, "ArrowRight");
    expect(matrix(id)[0]).toBeCloseTo(1.1);
    expect(matrix(id)[4]).toBeCloseTo(e + 1);
  });

  it("work on a rotated shape too: the arrows move it in the drawing, ] and [ resize it around its center", () => {
    const { drawing, target, select, matrix } = onTheApp({ tool: "rect" });
    const id = select();
    const angle = Math.PI / 6;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    drawing.update([{ id, transform: [cos, sin, -sin, cos, 5, 7] }]);
    const center = () => {
      const box = drawing.selection.bounds as DOMRectReadOnly;
      return [box.x + box.width / 2, box.y + box.height / 2] as const;
    };

    press(target, "ArrowRight");
    expect(matrix(id)).toEqual([cos, sin, -sin, cos, 6, 7]);
    press(target, "ArrowDown", { shiftKey: true });
    expect(matrix(id)).toEqual([cos, sin, -sin, cos, 6, 17]);
    press(target, "ArrowLeft");
    press(target, "ArrowUp");
    expect(matrix(id)).toEqual([cos, sin, -sin, cos, 5, 16]);

    const [cx, cy] = center();
    press(target, "]");
    const [a, b, c, d] = matrix(id);
    expect(a).toBeCloseTo(cos * 1.1);
    expect(b).toBeCloseTo(sin * 1.1);
    expect(c).toBeCloseTo(-sin * 1.1);
    expect(d).toBeCloseTo(cos * 1.1);
    const [nx, ny] = center();
    expect(Math.abs(nx - cx)).toBeLessThan(1);
    expect(Math.abs(ny - cy)).toBeLessThan(1);
    press(target, "[");
    expect(matrix(id)[0]).toBeCloseTo(cos);
    expect(matrix(id)[1]).toBeCloseTo(sin);
  });
});

describe("the arrow keys with nothing selected", () => {
  it("scroll a zoomed view, 50px (200 with Shift)", () => {
    const { canvas, drawing, target } = onTheApp();
    const x = () => drawing.pointOf(new MouseEvent("x", { clientX: 0, clientY: 0 })).x;
    drawing.changeCanvas({ zoom: 4 });
    const start = x();
    expect(press(target, "ArrowRight").defaultPrevented).toBe(true);
    const one = x() - start;
    expect(one).toBeGreaterThan(0);
    press(target, "ArrowRight", { shiftKey: true });
    expect(x() - start).toBeGreaterThan(one * 3);
    press(target, "ArrowLeft");
    press(target, "ArrowLeft", { shiftKey: true });
    expect(x()).toBeCloseTo(start, 3);
    expect(canvas.isConnected).toBe(true);
  });

  it("leave the page alone when the view is not zoomed", () => {
    const { target } = onTheApp();
    expect(press(target, "ArrowDown").defaultPrevented).toBe(false);
  });
});
