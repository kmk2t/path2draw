import { lineTool, penTool } from "path2draw";
import { type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { drawLine, fire, frames, key, setup } from "../../testing/app-main-mount.ts";
import { addShape } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

const shapesOf = (data: unknown) =>
  Object.values((data as { shapes: Record<string, { d: string }> }).shapes);

type XY = readonly [number, number];
const A: XY = [0.15, 0.2];
const B: XY = [0.45, 0.25];
const C: XY = [0.7, 0.6];
const D: XY = [0.3, 0.8];

describe("the line tool of the app", () => {
  function mount(tools?: DrawingAppOptions["tools"]) {
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:600px";
    document.body.append(container);
    const app = mountDrawingApp(container, { tools: tools as never, width: 800, height: 500 });
    later(() => {
      app.destroy();
      container.remove();
    });
    const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
    canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
    const box = canvas.getBoundingClientRect();
    const fire = (type: string, [x, y]: XY) =>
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
        }),
      );
    const click = (at: XY) => {
      fire("pointerdown", at);
      fire("pointerup", at);
    };
    const drag = (from: XY, to: XY) => {
      fire("pointerdown", from);
      fire("pointermove", to);
      fire("pointerup", to);
    };
    const key = (target: EventTarget, name: string) => {
      const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    };
    const names = () =>
      [...container.querySelectorAll(".p2d-layer-name")].map((name) => name.textContent);
    const commands = () =>
      shapesOf(app.drawing.toJSON()).map((shape) => shape.d.replace(/[^a-z]/gi, ""));
    key(canvas, "l");
    return { app, canvas, container, click, drag, key, names, commands };
  }

  it("extends one path with each press and release, and names it Line", () => {
    const { app, click, commands, names } = mount();
    click(A);
    click(B);
    click(C);
    expect(app.drawing.shapes).toHaveLength(1);
    expect(commands()).toEqual(["MLL"]);
    expect(names()).toEqual(["Line"]);
  });

  it("goes back one point for each undo", () => {
    const { app, click, commands } = mount();
    click(A);
    click(B);
    click(C);
    app.drawing.undo();
    expect(commands()).toEqual(["ML"]);
    app.drawing.undo();
    app.drawing.undo();
    expect(app.drawing.shapes).toHaveLength(0);
  });

  it("ends the line with a double press, Enter or Escape, and the next press starts another", () => {
    const { app, canvas, click, key, names } = mount();
    click(A);
    click(B);
    click(B);
    click(C);
    expect(app.drawing.shapes).toHaveLength(2);

    expect(key(canvas, "Enter").defaultPrevented).toBe(true);
    click(D);
    expect(app.drawing.shapes).toHaveLength(3);

    expect(key(canvas, "Escape").defaultPrevented).toBe(true);
    click(A);
    expect(app.drawing.shapes).toHaveLength(4);
    expect(names()).toEqual(["Line 4", "Line 3", "Line 2", "Line 1"]);
  });

  it("closes the line when it is let go at the first point", () => {
    const { app, click, commands } = mount();
    click(A);
    click(B);
    click(C);
    click(A);
    expect(commands()).toEqual(["MLLZ"]);
    click(D);
    expect(app.drawing.shapes).toHaveLength(2);
  });

  it("starts a new line when you switch to another tool and back", () => {
    const { app, canvas, click, key } = mount();
    click(A);
    click(B);
    key(canvas, "p");
    key(canvas, "l");
    click(C);
    expect(app.drawing.shapes).toHaveLength(2);
  });

  it("leaves Enter to a button that has the focus", () => {
    const { app, click, container, key } = mount();
    click(A);
    click(B);
    const button = container.querySelector<HTMLElement>("button")!;
    expect(key(button, "Enter").defaultPrevented).toBe(false);
    click(C);
    expect(app.drawing.shapes).toHaveLength(1);
  });

  it("ends the line with Escape while a shape is selected, as the other tools clear the selection", () => {
    const { app, canvas, click, key } = mount();
    click(A);
    click(B);
    app.drawing.select([app.drawing.shapes[0]!.id]);
    expect(key(canvas, "Escape").defaultPrevented).toBe(true);
    click(C);
    expect(app.drawing.shapes).toHaveLength(2);

    key(canvas, "v");
    app.drawing.select([app.drawing.shapes[0]!.id]);
    expect(app.drawing.selection.ids).toHaveLength(1);
    key(canvas, "Escape");
    expect(app.drawing.selection.ids).toEqual([]);
  });

  it("does not take Escape when there is no line to end, so a dialog can close", () => {
    const { canvas, click, key } = mount();
    expect(key(canvas, "Escape").defaultPrevented).toBe(false);
    click(A);
    click(B);
    expect(key(canvas, "Escape").defaultPrevented).toBe(true);
    expect(key(canvas, "Escape").defaultPrevented).toBe(false);
  });

  it("still draws one line at a time with an AppTool of lineTool", () => {
    const { app, drag } = mount([{ id: "line", make: () => lineTool() }]);
    drag(A, B);
    drag(C, D);
    expect(app.drawing.shapes).toHaveLength(2);
  });
});

describe("an ellipse and a rounded rectangle with the other tools", () => {
  const theAppFitsTheRoomThatTheFirstRowOfTheListMadeNarrower = frames;

  async function mount(shapeKey: KeyboardEventInit) {
    const { app, canvas } = setup({ width: 800, height: 500 });
    const { width, height } = app.drawing;
    const at = ([x, y]: readonly [number, number]): [number, number] => [x / width, y / height];
    const drag = (points: readonly [number, number][]) => {
      const [first, ...rest] = points;
      fire(canvas, "pointerdown", at(first as [number, number]));
      for (const p of rest) fire(canvas, "pointermove", at(p));
      fire(canvas, "pointerup", at(points.at(-1) as [number, number]));
    };
    key(canvas, shapeKey);
    drag([
      [100, 100],
      [300, 250],
    ]);
    expect(app.drawing.shapes).toHaveLength(1);
    await theAppFitsTheRoomThatTheFirstRowOfTheListMadeNarrower();
    const d = () => shapesOf(app.drawing.toJSON())[0]?.d as string;
    const moved = () => {
      const moved = app.drawing.shapes[0]?.transform;
      return [Math.round(moved?.[4] ?? 0), Math.round(moved?.[5] ?? 0)];
    };
    return { app, canvas, drag, d, d0: d(), moved };
  }

  const SHAPES = [
    { name: "an ellipse", shapeKey: { key: "o" }, edge: [200, 100], handleless: [300, 175] },
    {
      name: "a rounded rectangle",
      shapeKey: { key: "R", shiftKey: true },
      edge: [200, 100],
      handleless: [200, 100],
    },
  ] as const;

  for (const { name, shapeKey, edge, handleless } of SHAPES) {
    describe(name, () => {
      it("moves with the move tool, and its path data stays the same", async () => {
        const { canvas, drag, d, d0, moved } = await mount(shapeKey);
        key(canvas, { key: "v" });
        drag([
          [edge[0], edge[1]],
          [edge[0] + 60, edge[1] + 60],
        ]);
        expect(moved()).toEqual([60, 60]);
        expect(d()).toBe(d0);
      });

      it("loses only the touched part of its outline to the part eraser, as one undo step", async () => {
        const { app, canvas, drag, d, d0 } = await mount(shapeKey);
        key(canvas, { key: "E", shiftKey: true });
        drag([
          [edge[0], edge[1]],
          [edge[0] + 1, edge[1]],
        ]);
        expect(app.drawing.shapes).toHaveLength(1);
        expect(d()).not.toBe(d0);
        expect(d()).toMatch(/^M[\d.]+ [\d.]+[lc][-\d. lc]+$/);
        app.drawing.undo();
        expect(d()).toBe(d0);
      });

      it("has no handles for the edit tool: a press on its outline moves the whole shape", async () => {
        const { canvas, drag, d, d0, moved } = await mount(shapeKey);
        key(canvas, { key: "a" });
        drag([
          [handleless[0], handleless[1]],
          [handleless[0] + 20, handleless[1] + 20],
        ]);
        expect(d()).toBe(d0);
        expect(moved()).toEqual([20, 20]);
      });
    });
  }
});

describe("the ellipse tool and the rounded rectangle tool of the app", () => {
  function mount(lang?: "ja") {
    const { app, canvas, container } = setup({ lang }, 1000, 600);
    const draw = (shiftKey = false) => {
      fire(canvas, "pointerdown", [0.2, 0.2], { shiftKey });
      fire(canvas, "pointermove", [0.5, 0.4], { shiftKey });
      fire(canvas, "pointerup", [0.6, 0.5], { shiftKey });
    };
    const names = () =>
      [...container.querySelectorAll(".p2d-layer-name")].map((name) => name.textContent);
    return { app, canvas, container, draw, names };
  }

  const radii = (app: ReturnType<typeof mount>["app"]) => {
    const [shape] = shapesOf(app.drawing.toJSON());
    const [, rx, ry] = /A([\d.]+) ([\d.]+) /.exec(shape?.d ?? "") ?? [];
    return [rx, ry];
  };

  it("draws an ellipse with its button in the menu, and the layer is named Ellipse", async () => {
    const { app, container, draw, names } = mount();
    await userEvent.click(
      container.querySelector<HTMLElement>('[data-tool="rect"] .p2d-tool-face')!,
    );
    await userEvent.click(
      container.querySelector<HTMLElement>('.p2d-tool-menu [value="ellipse"]')!,
    );
    draw();
    const [shape] = shapesOf(app.drawing.toJSON());
    expect(shape?.d.replace(/[^a-z]/gi, "")).toBe("MAAZ");
    expect(names()).toEqual(["Circle"]);
  });

  it("draws with the key o, names the layer in Japanese, and one undo removes it", () => {
    const { app, canvas, draw, names } = mount("ja");
    key(canvas, { key: "o" });
    draw();
    expect(app.drawing.shapes).toHaveLength(1);
    expect(names()).toEqual(["円"]);
    app.drawing.undo();
    expect(app.drawing.shapes).toHaveLength(0);
    expect(names()).toEqual([]);
  });

  it("draws a circle while Shift is held", () => {
    const { app, canvas, draw } = mount();
    key(canvas, { key: "o" });
    draw(true);
    const [rx, ry] = radii(app);
    expect(rx).toBe(ry);
  });

  it("draws a rounded rectangle with its button, and the layer is named Rectangle", async () => {
    const { app, container, draw, names } = mount();
    await userEvent.click(
      container.querySelector<HTMLElement>('[data-tool="rect"] .p2d-tool-face')!,
    );
    await userEvent.click(
      container.querySelector<HTMLElement>('.p2d-tool-menu [value="roundRect"]')!,
    );
    draw();
    const [shape] = shapesOf(app.drawing.toJSON());
    expect(shape?.d.replace(/[^a-z]/gi, "")).toBe("MLALALALAZ");
    expect(names()).toEqual(["Rectangle"]);
  });

  it("draws with the key Shift+R, names the layer in Japanese, and one undo removes it", () => {
    const { app, canvas, draw, names } = mount("ja");
    key(canvas, { key: "R", shiftKey: true });
    draw();
    expect(app.drawing.shapes).toHaveLength(1);
    expect(names()).toEqual(["四角"]);
    app.drawing.undo();
    expect(app.drawing.shapes).toHaveLength(0);
    expect(names()).toEqual([]);
  });

  it("names the rounded rectangle Rounded rectangle, and 角丸四角 in Japanese", () => {
    expect(
      mount().container.querySelector('[data-tool="roundRect"]')?.getAttribute("title"),
    ).toContain("Rounded rectangle");
    expect(
      mount("ja").container.querySelector('[data-tool="roundRect"]')?.getAttribute("title"),
    ).toContain("角丸四角");
  });

  it("draws a square while Shift is held", () => {
    const { app, canvas, draw } = mount();
    key(canvas, { key: "R", shiftKey: true });
    draw(true);
    const [rx, ry] = radii(app);
    expect(rx).toBe(ry);
  });
});

describe("the colors, the widths and the tools that the app starts with", () => {
  const radios = (root: HTMLElement, group: string) => [
    ...root.querySelectorAll<HTMLInputElement>(
      `.p2d-${group} input[type=radio]:not(.p2d-inspector *)`,
    ),
  ];
  const radio = (root: HTMLElement, group: string, value: string) =>
    root.querySelector<HTMLInputElement>(
      `.p2d-${group} input[type=radio][value="${value}"]:not(.p2d-inspector *)`,
    )!;
  const RED = "#e03131";
  const BLUE = "#1c7ed6";
  const shape = (app: ReturnType<typeof setup>["app"], color: string) =>
    addShape(app.drawing, "M100 100L300 300", { strokeStyle: color, lineWidth: 5 });
  const styleOf = (app: ReturnType<typeof setup>["app"], id: string) =>
    app.drawing.getByIds([id])[0]?.style;

  it("starts with the first tool, the first color, no fill and the middle width, and gives the drawing its tool", () => {
    const { app, root } = setup();
    expect(app.tool).toBe("pen");
    expect(app.drawing.color).toBe("#1f2328");
    expect(app.drawing.fill).toBeNull();
    expect(app.drawing.lineWidth).toBe(5);
    expect(app.drawing.tool).not.toBeNull();
    expect(radios(root, "palette").map((r) => r.getAttribute("aria-label"))).toEqual([
      "Black",
      "Red",
      "Orange",
      "Green",
      "Blue",
    ]);
    expect(radios(root, "widths").map((r) => Number(r.value))).toEqual([2, 5, 12]);
  });

  it("takes the first values and the lists from the options", () => {
    const { app, root } = setup({
      tool: "rect",
      colors: ["#000", { value: "#f00", label: "Signal" }],
      lineWidths: [1, 3],
      color: "#f00",
      lineWidth: 3,
      lang: "ja",
    });
    expect([app.tool, app.drawing.color, app.drawing.lineWidth]).toEqual(["rect", "#f00", 3]);
    expect(radios(root, "palette").map((r) => [r.value, r.getAttribute("aria-label")])).toEqual([
      ["#000", "#000"],
      ["#f00", "Signal"],
    ]);
    expect(radios(root, "widths").map((r) => Number(r.value))).toEqual([1, 3]);
    expect(root.querySelector('.p2d-tool[data-tool="rect"]')?.getAttribute("title")).toContain(
      "四角",
    );
  });

  describe("a color and a width of the lists", () => {
    it("restyle only the selected shape, and keep the color and the width of the next shape", () => {
      const { app, root } = setup({ tool: "move" });
      const other = shape(app, BLUE);
      const selected = shape(app, BLUE);
      app.drawing.select([selected]);
      const tool = app.drawing.tool;

      radio(root, "palette", RED).click();
      radio(root, "widths", "12").click();

      expect(styleOf(app, selected)).toMatchObject({ strokeStyle: RED, lineWidth: 12 });
      expect(styleOf(app, other)).toMatchObject({ strokeStyle: BLUE, lineWidth: 5 });
      expect([app.drawing.color, app.drawing.lineWidth, app.tool]).toEqual([
        "#1f2328",
        5,
        "select",
      ]);
      expect(app.drawing.tool).toBe(tool);
      expect(app.drawing.selection.ids).toEqual([selected]);
    });

    it("restyle the selected shape again with the color that is already current", () => {
      const { app, root } = setup({ tool: "move", color: RED });
      const selected = shape(app, BLUE);
      app.drawing.select([selected]);
      radio(root, "palette", RED).click();
      expect(styleOf(app, selected)?.strokeStyle).toBe(RED);
      app.drawing.update([{ id: selected, style: { strokeStyle: BLUE } }]);
      radio(root, "palette", RED).click();
      expect(styleOf(app, selected)?.strokeStyle).toBe(RED);
    });

    it("change the color and the width of the next line when nothing is selected, and keep the tool", () => {
      const { app, root, canvas } = setup();
      const tool = app.drawing.tool;
      radio(root, "palette", RED).click();
      radio(root, "widths", "12").click();
      expect([app.drawing.color, app.drawing.lineWidth]).toEqual([RED, 12]);
      expect(app.drawing.tool).toBe(tool);
      drawLine(canvas);
      expect(styleOf(app, app.drawing.shapes[0]!.id)).toMatchObject({
        strokeStyle: RED,
        lineWidth: 12,
      });
    });

    it("switch a tool that does not paint to the first tool that paints", () => {
      const { app, root } = setup({ tools: ["eraser", "rect", "pen"], tool: "eraser" });
      radio(root, "palette", RED).click();
      expect(app.tool).toBe("rect");
      app.tool = "eraser";
      radio(root, "widths", "2").click();
      expect(app.tool).toBe("rect");
    });
  });

  describe("the fill", () => {
    const pickFill = (root: HTMLElement, color: string | "none") => {
      root.querySelector<HTMLButtonElement>('.p2d-target[data-target="fill"]')!.click();
      const input =
        color === "none"
          ? root.querySelector<HTMLInputElement>('.p2d-palette input[type=radio][value=""]')!
          : radio(root, "palette", color);
      input.click();
    };

    it("is the fill option at first, and a color or no fill changes the next shape", () => {
      const { app, root, canvas } = setup({ tool: "rect", fill: BLUE });
      expect(app.drawing.fill).toBe(BLUE);
      drawLine(canvas);
      expect(styleOf(app, app.drawing.shapes[0]!.id)?.fillStyle).toBe(BLUE);

      pickFill(root, "none");
      expect(app.drawing.fill).toBeNull();
      drawLine(canvas);
      expect(styleOf(app, app.drawing.shapes[1]!.id)?.fillStyle).toBeUndefined();
    });

    it("restyles the selected shape in one undo step, and keeps the fill of the next shape", () => {
      const { app, root } = setup({ tool: "move" });
      const selected = shape(app, BLUE);
      app.drawing.select([selected]);

      pickFill(root, RED);
      expect(styleOf(app, selected)?.fillStyle).toBe(RED);
      expect(app.drawing.fill).toBeNull();
      expect(app.tool).toBe("select");

      pickFill(root, "none");
      expect(styleOf(app, selected)?.fillStyle).toBeUndefined();
      app.drawing.undo();
      expect(styleOf(app, selected)?.fillStyle).toBe(RED);
      app.drawing.undo();
      expect(styleOf(app, selected)?.fillStyle).toBeUndefined();
    });

    it("switches a tool that does not paint to the first shape tool, or to the first tool that paints", () => {
      const withShapes = setup({ tools: ["eraser", "pen", "rect"], tool: "eraser" });
      pickFill(withShapes.root, RED);
      expect(withShapes.app.tool).toBe("rect");

      const noShapes = setup({ tools: ["eraser", "pen"], tool: "eraser" });
      pickFill(noShapes.root, RED);
      expect(noShapes.app.tool).toBe("pen");

      const painting = setup({ tools: ["pen", "rect"], tool: "pen" });
      pickFill(painting.root, RED);
      expect(painting.app.tool).toBe("pen");
    });
  });

  describe("the tool", () => {
    it("clears the selection when the new tool does not select, and keeps it when it does", () => {
      const { app } = setup({ tools: ["pen", "move", "edit"], tool: "move" });
      const selected = shape(app, BLUE);
      app.drawing.select([selected]);
      app.tool = "edit";
      expect(app.drawing.selection.ids).toEqual([selected]);
      app.tool = "pen";
      expect(app.drawing.selection.ids).toEqual([]);
    });

    it("gives the drawing the new tool", () => {
      const { app } = setup();
      const before = app.drawing.tool;
      app.tool = "eraser";
      expect(app.drawing.tool).not.toBe(before);
      expect(app.drawing.tool).not.toBeNull();
    });
  });

  it("while disabled, takes the tool from the drawing, ignores the lists, and gives a tool back", () => {
    const { app, root, canvas } = setup({ tool: "move" });
    const selected = shape(app, BLUE);
    app.drawing.select([selected]);

    app.disabled = true;
    expect(app.drawing.tool).toBeNull();
    app.tool = "pen";
    radio(root, "palette", RED).click();
    radio(root, "widths", "12").click();
    expect([app.tool, app.drawing.color, app.drawing.fill, app.drawing.lineWidth]).toEqual([
      "select",
      "#1f2328",
      null,
      5,
    ]);
    expect(styleOf(app, selected)?.strokeStyle).toBe(BLUE);
    drawLine(canvas);
    expect(app.drawing.shapes).toHaveLength(1);

    app.disabled = false;
    expect(app.drawing.tool).not.toBeNull();
  });
});

describe("a tool that the app made with its reach", () => {
  it("is 16 for a finger and 8 for a mouse or a pen", () => {
    const seen: ((event: PointerEvent) => number)[] = [];
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;left:0;top:0;width:800px;height:600px";
    document.body.append(container);
    const app = mountDrawingApp(container, {
      tools: [
        {
          id: "pen",
          make: ({ reach }) => {
            seen.push(reach);
            return penTool();
          },
        },
      ],
    });
    later(() => {
      app.destroy();
      container.remove();
    });
    const reach = seen.at(-1) as (event: PointerEvent) => number;
    expect(reach(new PointerEvent("pointerdown", { pointerType: "touch" }))).toBe(16);
    expect(reach(new PointerEvent("pointerdown", { pointerType: "mouse" }))).toBe(8);
    expect(reach(new PointerEvent("pointerdown", { pointerType: "pen" }))).toBe(8);
  });
});
// 時間を測るための一時的な行
