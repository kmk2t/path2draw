import { type DrawOptions, lineTool, penTool, shapeTool, type Tool } from "path2draw";
import { describe, expect, it } from "vitest";
import { board } from "../../testing/pen-input.ts";

/** A canvas with a drawing; `drag` draws one line and gives the style of the shape it made */
function setup(options: DrawOptions = {}) {
  const b = board(options);
  const drag = (between?: () => void) => {
    b.fire("pointerdown", [100, 100]);
    b.fire("pointermove", [200, 150]);
    between?.();
    b.fire("pointermove", [300, 300]);
    b.fire("pointerup", [300, 300]);
    const last = b.drawing.paths.at(-1);
    return last && b.drawing.get(last)?.style;
  };
  return { ...b, drag };
}

const TOOLS: Record<string, (o?: { strokeStyle?: string; lineWidth?: number }) => Tool> = {
  "penTool (a line drawn freehand)": (o) => penTool(o),
  "lineTool (a straight line)": (o) => lineTool(o),
  "shapeTool (a rectangle)": (o) => shapeTool(o),
};

describe.each(Object.entries(TOOLS))("drawing.color and drawing.lineWidth with %s", (_, make) => {
  it("the next line has them", () => {
    const { drawing, drag } = setup({ tool: make() });
    drawing.color = "#e03131";
    drawing.lineWidth = 9;
    expect(drag()).toMatchObject({ strokeStyle: "#e03131", lineWidth: 9 });
  });

  it("a tool made with its own strokeStyle and lineWidth keeps them", () => {
    const { drawing, drag } = setup({ tool: make({ strokeStyle: "#111", lineWidth: 3 }) });
    drawing.color = "#e03131";
    drawing.lineWidth = 9;
    expect(drag()).toMatchObject({ strokeStyle: "#111", lineWidth: 3 });
  });

  it("the line being drawn keeps the color and the width it started with", () => {
    const { drawing, drag } = setup({ tool: make() });
    drawing.color = "#1971c2";
    const style = drag(() => {
      drawing.color = "#e03131";
      drawing.lineWidth = 9;
    });
    expect(style).toMatchObject({ strokeStyle: "#1971c2", lineWidth: 2 });
    expect(drag()).toMatchObject({ strokeStyle: "#e03131", lineWidth: 9 });
  });
});

describe("drawing.color and drawing.lineWidth", () => {
  it('are "#000" and 2 by default, and the options of draw set them', () => {
    expect(setup().drawing).toMatchObject({ color: "#000", lineWidth: 2 });
    const { drawing, drag } = setup({ tool: penTool(), color: "#2f9e44", lineWidth: 6 });
    expect(drawing).toMatchObject({ color: "#2f9e44", lineWidth: 6 });
    expect(drag()).toMatchObject({ strokeStyle: "#2f9e44", lineWidth: 6 });
  });

  it('do not change the shapes already drawn, and make no undo step and no "change" event', () => {
    const { drawing, drag, changes } = setup({ tool: penTool() });
    drag();
    const [shape] = drawing.paths as [Path2D];
    changes.length = 0;

    drawing.color = "#e03131";
    drawing.lineWidth = 9;

    expect(changes).toEqual([]);
    expect(drawing.get(shape)?.style).toMatchObject({ strokeStyle: "#000", lineWidth: 2 });
    drawing.undo();
    expect(drawing.paths).toEqual([]);
    expect(drawing.canUndo).toBe(false);
    expect(drawing).toMatchObject({ color: "#e03131", lineWidth: 9 });
  });

  it("lineWidth that is not a finite number greater than 0 throws TypeError or RangeError and keeps the width", () => {
    const { drawing } = setup();
    drawing.lineWidth = 4;
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => {
        drawing.lineWidth = bad;
      }, String(bad)).toThrow(RangeError);
      expect(() => setup({ lineWidth: bad }), String(bad)).toThrow(RangeError);
    }
    for (const bad of ["5", null]) {
      expect(() => {
        drawing.lineWidth = bad as unknown as number;
      }, String(bad)).toThrow(TypeError);
      expect(() => setup({ lineWidth: bad as unknown as number }), String(bad)).toThrow(TypeError);
    }
    expect(drawing.lineWidth).toBe(4);
  });

  it("color that is not a string throws TypeError and > 200 chars throws RangeError", () => {
    const { drawing } = setup();
    drawing.color = "red";
    for (const bad of [null, undefined, 0, {}]) {
      expect(() => {
        drawing.color = bad as string;
      }, String(bad)).toThrow(TypeError);
    }
    expect(() => setup({ color: 0 as unknown as string })).toThrow(TypeError);
    expect(() => {
      drawing.color = "a".repeat(201);
    }).toThrow(RangeError);
    expect(() => setup({ color: "a".repeat(201) })).toThrow(RangeError);
    expect(drawing.color).toBe("red");
  });
});

describe("drawing.fill", () => {
  it("defaults to null, can be set by draw options and cleared with null", () => {
    expect(setup().drawing.fill).toBeNull();
    expect(setup({ fill: null }).drawing.fill).toBeNull();
    const { drawing, drag } = setup({ tool: shapeTool(), fill: "#ffd43b" });
    expect(drawing.fill).toBe("#ffd43b");
    expect(drag()).toMatchObject({ strokeStyle: "#000", fillStyle: "#ffd43b" });
    drawing.fill = "#2f9e44";
    expect(drawing.fill).toBe("#2f9e44");
    expect(drag()).toMatchObject({ fillStyle: "#2f9e44" });
    drawing.fill = null;
    expect(drawing.fill).toBeNull();
    expect(drag()?.fillStyle).toBeUndefined();
  });

  it('does not change existing shapes, and makes no undo step and no "change" event', () => {
    const { drawing, drag, changes } = setup({ tool: shapeTool() });
    drag();
    const [shape] = drawing.paths as [Path2D];
    changes.length = 0;

    drawing.fill = "#e03131";

    expect(changes).toEqual([]);
    expect(drawing.get(shape)?.style.fillStyle).toBeUndefined();
    drawing.undo();
    expect(drawing.paths).toEqual([]);
    expect(drawing.canUndo).toBe(false);
    expect(drawing.fill).toBe("#e03131");
  });

  it("a tool reads it when the press starts, and the fill changed during a drag goes to the next shape", () => {
    const { drawing, drag } = setup({ tool: shapeTool(), fill: "#1971c2" });
    const first = drag(() => {
      drawing.fill = "#e03131";
    });
    expect(first?.fillStyle).toBe("#1971c2");
    expect(drag()?.fillStyle).toBe("#e03131");
  });

  it("throws TypeError for non-string/non-null and RangeError for > 200 chars, keeping the value", () => {
    const { drawing } = setup();
    drawing.fill = "#36c";
    for (const bad of [undefined, 0, {}]) {
      expect(() => {
        drawing.fill = bad as string | null;
      }, String(bad)).toThrow(TypeError);
    }
    expect(() => setup({ fill: 0 as unknown as string })).toThrow(TypeError);
    expect(() => {
      drawing.fill = "a".repeat(201);
    }).toThrow(RangeError);
    expect(() => setup({ fill: "a".repeat(201) })).toThrow(RangeError);
    expect(drawing.fill).toBe("#36c");
  });

  it("is a no-op after destroy()", () => {
    const { drawing } = setup({ fill: "#36c" });
    drawing.destroy();
    expect(() => {
      drawing.fill = "#f00";
    }).not.toThrow();
    expect(drawing.fill).toBe("#36c");
  });
});
