import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { dragOn, LINE, mountApp, press } from "../../testing/app-layers-mount.ts";
import { later } from "../../testing/ui.ts";

// The keys heard on the app: `select` draws a line with the tool of the app and selects it
function onTheApp(options: DrawingAppOptions = {}) {
  const parts = mountApp(options);
  const { canvas, drawing, root } = parts;
  const select = () => {
    dragOn(canvas, LINE);
    const path = drawing.paths[0] as Path2D;
    drawing.select(path);
    return path;
  };
  return { ...parts, target: root, select };
}

describe("the zoom keys", () => {
  it("+, = and - zoom by 1.25, 0 goes back to 1", () => {
    const { drawing, target } = onTheApp();
    expect(press(target, "+", { shiftKey: true }).defaultPrevented).toBe(true);
    expect(drawing.zoom).toBe(1.25);
    press(target, "=");
    expect(drawing.zoom).toBe(1.5625);
    press(target, "-");
    expect(drawing.zoom).toBe(1.25);
    press(target, "0");
    expect(drawing.zoom).toBe(1);
  });

  it("leaves Ctrl + 0 and Ctrl + plus to the browser", () => {
    const { drawing, target } = onTheApp();
    expect(press(target, "+", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press(target, "=", { metaKey: true }).defaultPrevented).toBe(false);
    expect(drawing.zoom).toBe(1);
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
    expect(drawing.zoom).toBe(1);
  });

  it("are left out with zoom: false", () => {
    const { drawing, target } = onTheApp({ zoom: false });
    expect(press(target, "+", { shiftKey: true }).defaultPrevented).toBe(false);
    expect(drawing.zoom).toBe(1);
  });
});

describe("the keys that resize and move the selected shape", () => {
  it("] and [ resize around the center as one undo step", () => {
    const { drawing, target, select } = onTheApp({ tool: "rect" });
    const path = select();
    const before = drawing.get(path)?.d as string;
    const center = (d: string) => {
      const n = d.match(/-?\d+(\.\d+)?/g)?.map(Number) as number[];
      const xs = n.filter((_, i) => i % 2 === 0);
      const ys = n.filter((_, i) => i % 2 === 1);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    };
    press(target, "]");
    expect(drawing.get(path)?.transform.a).toBeCloseTo(1.1);
    const [cx = 0, cy = 0] = center(before);
    const [nx = 0, ny = 0] = center(drawing.get(path)?.d as string);
    expect(Math.abs(nx - cx)).toBeLessThan(1);
    expect(Math.abs(ny - cy)).toBeLessThan(1);
    press(target, "[");
    expect(drawing.get(path)?.transform.a).toBeCloseTo(1);
    drawing.undo();
    drawing.undo();
    expect(drawing.get(path)?.transform.a).toBe(1);
    expect(drawing.get(path)?.transform.e).toBe(0);
    expect(drawing.paths).toHaveLength(1);
  });

  it("one ] is one undo step", () => {
    const { drawing, target, select } = onTheApp();
    const path = select();
    press(target, "]");
    drawing.undo();
    expect(drawing.get(path)?.transform.a).toBe(1);
    expect(drawing.paths).toHaveLength(1);
  });

  it("does not shrink a shape under 4 units", () => {
    const { drawing, target, select } = onTheApp();
    const path = select();
    for (let i = 0; i < 100; i++) press(target, "[");
    const scale = drawing.get(path)?.transform.a as number;
    press(target, "[");
    expect(drawing.get(path)?.transform.a).toBe(scale);
    expect(scale).toBeGreaterThan(0);
  });

  it("the arrow keys move it 1 unit, and 10 with Shift, each as one undo step", () => {
    const { drawing, target, select } = onTheApp();
    const path = select();
    expect(press(target, "ArrowRight").defaultPrevented).toBe(true);
    expect(drawing.get(path)?.transform.e).toBe(1);
    press(target, "ArrowDown", { shiftKey: true });
    expect(drawing.get(path)?.transform.f).toBe(10);
    press(target, "ArrowLeft");
    press(target, "ArrowUp");
    expect(drawing.get(path)?.transform.e).toBe(0);
    expect(drawing.get(path)?.transform.f).toBe(9);
    drawing.undo();
    expect(drawing.get(path)?.transform.f).toBe(10);
    drawing.undo();
    expect(drawing.get(path)?.transform.e).toBe(1);
    drawing.undo();
    drawing.undo();
    expect(drawing.get(path)?.transform.e).toBe(0);
    expect(drawing.get(path)?.transform.f).toBe(0);
  });

  it("work with zoom: false too", () => {
    const { drawing, target, select } = onTheApp({ zoom: false });
    const path = select();
    press(target, "]");
    const e = drawing.get(path)?.transform.e as number;
    press(target, "ArrowRight");
    expect(drawing.get(path)?.transform.a).toBeCloseTo(1.1);
    expect(drawing.get(path)?.transform.e).toBeCloseTo(e + 1);
  });
});

describe("the arrow keys with nothing selected", () => {
  it("scroll a zoomed view, 50px (200 with Shift)", () => {
    const { canvas, drawing, target } = onTheApp();
    const x = () => drawing.pointOf(new MouseEvent("x", { clientX: 0, clientY: 0 })).x;
    drawing.zoom = 4;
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
