import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { drag, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the tools are made for a real drawing, which keeps and draws their shapes
import { type DrawingData, draw } from "../index.ts";
// colocation-ignore: the app gives the tools their buttons, their keys and the names of their layers
import { mountDrawingApp } from "./app.ts";
import { edit, ellipse, move, partEraser, roundRect, type ToolDef } from "./tools.ts";

const MOUSE = { reach: () => 8 };

const shapesOf = (data: unknown) =>
  Object.values((data as DrawingData & { shapes: Record<string, { d: string }> }).shapes);

function withShape(tool: ToolDef) {
  const { canvas, drawing } = setupDrawing(draw);
  drawing.tool = tool.make(MOUSE);
  drag(canvas, [
    [100, 100],
    [300, 250],
  ]);
  expect(shapesOf(drawing.toJSON())).toHaveLength(1);
  return { canvas, drawing, d: shapesOf(drawing.toJSON())[0]?.d as string };
}

describe("an ellipse with the other tools", () => {
  it("moves with the move tool, and its path data stays the same", () => {
    const { canvas, drawing, d } = withShape(ellipse());
    drawing.tool = move().make(MOUSE);
    drag(canvas, [
      [200, 100],
      [260, 160],
    ]);
    const path = drawing.paths[0] as Path2D;
    const moved = drawing.get(path)?.transform;
    expect([moved?.e, moved?.f]).toEqual([60, 60]);
    expect(shapesOf(drawing.toJSON())[0]?.d).toBe(d);
  });

  it("loses only the touched part of its outline to the part eraser, as one undo step", () => {
    const { canvas, drawing, d } = withShape(ellipse());
    drawing.tool = partEraser().make(MOUSE);
    drag(canvas, [
      [200, 100],
      [201, 100],
    ]);
    expect(drawing.paths).toHaveLength(1);
    expect(shapesOf(drawing.toJSON())[0]?.d).toMatch(/^M[\d.]+ [\d.]+c[-\d. c]+$/);
    drawing.undo();
    expect(shapesOf(drawing.toJSON())[0]?.d).toBe(d);
  });

  it("has no handles for the edit tool: a press on its end point moves the whole shape", () => {
    const { canvas, drawing, d } = withShape(ellipse());
    drawing.tool = edit().make(MOUSE);
    drag(canvas, [
      [300, 175],
      [320, 195],
    ]);
    expect(shapesOf(drawing.toJSON())[0]?.d).toBe(d);
    const moved = drawing.get(drawing.paths[0] as Path2D)?.transform;
    expect([moved?.e, moved?.f]).toEqual([20, 20]);
  });
});

describe("a rounded rectangle with the other tools", () => {
  it("moves with the move tool, and its path data stays the same", () => {
    const { canvas, drawing, d } = withShape(roundRect());
    drawing.tool = move().make(MOUSE);
    drag(canvas, [
      [200, 100],
      [260, 160],
    ]);
    const moved = drawing.get(drawing.paths[0] as Path2D)?.transform;
    expect([moved?.e, moved?.f]).toEqual([60, 60]);
    expect(shapesOf(drawing.toJSON())[0]?.d).toBe(d);
  });

  it("loses only the touched part of its outline to the part eraser, as one undo step", () => {
    const { canvas, drawing, d } = withShape(roundRect());
    drawing.tool = partEraser().make(MOUSE);
    drag(canvas, [
      [200, 100],
      [201, 100],
    ]);
    expect(drawing.paths).toHaveLength(1);
    expect(shapesOf(drawing.toJSON())[0]?.d).toMatch(/^M[\d.]+ [\d.]+[lc][-\d. lc]+$/);
    drawing.undo();
    expect(shapesOf(drawing.toJSON())[0]?.d).toBe(d);
  });

  it("has no handles for the edit tool: a press on its corner moves the whole shape", () => {
    const { canvas, drawing, d } = withShape(roundRect());
    drawing.tool = edit().make(MOUSE);
    drag(canvas, [
      [200, 100],
      [220, 120],
    ]);
    expect(shapesOf(drawing.toJSON())[0]?.d).toBe(d);
    const moved = drawing.get(drawing.paths[0] as Path2D)?.transform;
    expect([moved?.e, moved?.f]).toEqual([20, 20]);
  });
});

describe("the ellipse tool of the app", () => {
  function mount(labels?: "ja") {
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:600px";
    document.body.append(container);
    const app = mountDrawingApp(container, { lang: labels });
    later(() => {
      app.destroy();
      container.remove();
    });
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    const box = canvas.getBoundingClientRect();
    const fire = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: box.left + box.width * x,
          clientY: box.top + box.height * y,
          ...init,
        }),
      );
    const draw = (shiftKey = false) => {
      fire("pointerdown", 0.2, 0.2, { shiftKey });
      fire("pointermove", 0.5, 0.4, { shiftKey });
      fire("pointerup", 0.6, 0.5, { shiftKey });
    };
    const names = () =>
      [...container.querySelectorAll(".p2d-layer-name")].map((name) => name.textContent);
    return { app, canvas, container, draw, names };
  }

  it("draws an ellipse with its button, and the layer is named Ellipse", async () => {
    const { app, container, draw, names } = mount();
    await userEvent.click(container.querySelector<HTMLElement>(".p2d-tool-more")!);
    await userEvent.click(
      container.querySelector<HTMLElement>('.p2d-tool-menu [value="ellipse"]')!,
    );
    draw();
    const [shape] = shapesOf(app.drawing.toJSON());
    expect(shape?.d.replace(/[^a-z]/gi, "")).toBe("MAAZ");
    expect(names()).toEqual(["Ellipse"]);
  });

  it("draws with the key o, names the layer 楕円 in Japanese, and one undo removes it", () => {
    const { app, canvas, draw, names } = mount("ja");
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "o", bubbles: true }));
    draw();
    expect(app.drawing.paths).toHaveLength(1);
    expect(names()).toEqual(["楕円"]);
    app.drawing.undo();
    expect(app.drawing.paths).toHaveLength(0);
    expect(names()).toEqual([]);
  });

  it("draws a circle while Shift is held", () => {
    const { app, canvas, draw } = mount();
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "o", bubbles: true }));
    draw(true);
    const path = app.drawing.paths[0] as Path2D;
    expect(path).toBeInstanceOf(Path2D);
    const [shape] = shapesOf(app.drawing.toJSON());
    const [, rx, ry] = /A([\d.]+) ([\d.]+) /.exec(shape?.d ?? "") ?? [];
    expect(rx).toBe(ry);
  });
});

describe("the rounded rectangle tool of the app", () => {
  function mount(labels?: "ja") {
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:600px";
    document.body.append(container);
    const app = mountDrawingApp(container, { lang: labels });
    later(() => {
      app.destroy();
      container.remove();
    });
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    const box = canvas.getBoundingClientRect();
    const fire = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: box.left + box.width * x,
          clientY: box.top + box.height * y,
          ...init,
        }),
      );
    const draw = (shiftKey = false) => {
      fire("pointerdown", 0.2, 0.2, { shiftKey });
      fire("pointermove", 0.5, 0.4, { shiftKey });
      fire("pointerup", 0.6, 0.5, { shiftKey });
    };
    const names = () =>
      [...container.querySelectorAll(".p2d-layer-name")].map((name) => name.textContent);
    return { app, canvas, container, draw, names };
  }

  it("draws with its button, and the layer is named Rectangle", async () => {
    const { app, container, draw, names } = mount();
    await userEvent.click(container.querySelector<HTMLElement>(".p2d-tool-more")!);
    await userEvent.click(
      container.querySelector<HTMLElement>('.p2d-tool-menu [value="roundRect"]')!,
    );
    draw();
    const [shape] = shapesOf(app.drawing.toJSON());
    expect(shape?.d.replace(/[^a-z]/gi, "")).toBe("MLALALALAZ");
    expect(names()).toEqual(["Rectangle"]);
  });

  it("draws with the key Shift+R, names the layer 四角 in Japanese, and one undo removes it", () => {
    const { app, canvas, draw, names } = mount("ja");
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "R", shiftKey: true, bubbles: true }));
    draw();
    expect(app.drawing.paths).toHaveLength(1);
    expect(names()).toEqual(["四角"]);
    app.drawing.undo();
    expect(app.drawing.paths).toHaveLength(0);
    expect(names()).toEqual([]);
  });

  it("labels its button Rounded, and 角丸 in Japanese", () => {
    const en = mount();
    expect(en.container.querySelector('[data-tool="roundRect"]')?.textContent).toContain("Rounded");
    const ja = mount("ja");
    expect(ja.container.querySelector('[data-tool="roundRect"]')?.textContent).toContain("角丸");
  });

  it("draws a square while Shift is held", () => {
    const { app, canvas, draw } = mount();
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "R", shiftKey: true, bubbles: true }));
    draw(true);
    expect(app.drawing.paths[0]).toBeInstanceOf(Path2D);
    const [shape] = shapesOf(app.drawing.toJSON());
    const [, rx, ry] = /A([\d.]+) ([\d.]+) /.exec(shape?.d ?? "") ?? [];
    expect(rx).toBe(ry);
  });
});
