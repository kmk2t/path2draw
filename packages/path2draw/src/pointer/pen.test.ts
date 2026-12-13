import { describe, expect, expectTypeOf, it } from "vitest";
import { fakeStore, type Shape, Z_FORMAT } from "../../testing/fake-store.ts";
import { type Env, resizesWithTwoFingers, sample, toolOn } from "../../testing/tool.ts";
import { type PenToolOptions, penTool } from "./pen.ts";

function setup(options: Parameters<typeof penTool>[0] = { strokeStyle: "#112233", lineWidth: 6 }) {
  const store = fakeStore();
  const { drafts, press } = toolOn(penTool(options), store);
  return { store, start: press, drafts };
}

const pen = (x: number, y: number, pressure: number) => sample(x, y, { pressure });

const shapes = (s: ReturnType<typeof setup>["store"]): Shape[] =>
  Object.values(s.getScene().shapes);

/** Where the path data of `shape` ends: its M and its relative c and l, added up. */
function endOf(shape: Shape | undefined): number[] {
  let at = [0, 0];
  const d = shape?.type === "path" ? shape.d : "";
  for (const [, command, args] of d.matchAll(/([MmCcLl])([^MmCcLlZz]*)/g)) {
    const n = (args as string)
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const size = command === "c" || command === "C" ? 6 : 2;
    for (let i = 0; i + size <= n.length; i += size) {
      const [x, y] = n.slice(i + size - 2, i + size) as [number, number];
      at =
        command === command?.toUpperCase()
          ? [x, y]
          : [(at[0] as number) + x, (at[1] as number) + y];
    }
  }
  return at;
}

describe("penTool", () => {
  it("does not let two fingers resize the selected shape: they zoom the canvas", () => {
    expect(resizesWithTwoFingers(penTool())).toBe(false);
  });

  it("a single tap makes a path that shows a dot", () => {
    const { store, start } = setup();
    const drag = start(sample(5, 6));
    drag?.end?.(sample(5, 6));
    expect(shapes(store)[0]).toMatchObject({
      type: "path",
      d: "M5 6l0.01 0",
      style: { strokeStyle: "#112233", lineWidth: 6, lineCap: "round" },
    });
  });

  it("a stroke that moves ends as a path of relative curves through its first and last point", () => {
    const { store, start } = setup();
    const drag = start(sample(0, 0));
    drag?.move?.([sample(10, 0)]);
    drag?.end?.(sample(20, 0));
    const [s] = shapes(store);
    expect(s).toMatchObject({ type: "path", d: expect.stringMatching(/^M0 0c/) });
    expect(s).not.toHaveProperty("points");
    expect(s).not.toHaveProperty("pressures");
    expect(endOf(s)).toEqual([20, 0]);
  });

  it("a stroke that only gets points too close to the first one stays a dot", () => {
    const { store, start } = setup();
    const drag = start(sample(5, 6));
    drag?.move?.([sample(5.2, 6), sample(5, 6.3)]);
    drag?.end?.(sample(5.1, 6.1));
    expect(shapes(store)[0]).toMatchObject({ d: "M5 6l0.01 0" });
  });

  it("two points make a straight line", () => {
    const { store, start } = setup();
    start(sample(5, 6))?.end?.(sample(15, 2));
    expect(shapes(store)[0]).toMatchObject({ d: "M5 6l10 -4" });
  });

  it("with a pen, the release point is not added and the pressures are not kept", () => {
    const { store, start } = setup();
    const drag = start(pen(0, 0, 0.2));
    drag?.move?.([pen(10, 0, 0.4), pen(20, 0, 0.6)]);
    drag?.move?.([pen(30, 0, 0.8)]);
    drag?.end?.(pen(40, 0, 0));
    const [s] = shapes(store);
    expect(s).toMatchObject({ type: "path" });
    expect(s).not.toHaveProperty("pressures");
    expect(endOf(s)).toEqual([30, 0]);
  });

  it("writes the path under the id and z of the line it was drawing", () => {
    const { store, start } = setup();
    const drag = start(sample(0, 0));
    const [before] = shapes(store);
    drag?.move?.([sample(10, 0)]);
    drag?.end?.(sample(20, 0));
    expect(shapes(store)).toHaveLength(1);
    expect(shapes(store)[0]).toMatchObject({ id: before?.id, z: before?.z });
  });

  it("draws a line as a stroke of points until it ends", () => {
    const { store, start } = setup();
    const drag = start(sample(0, 0));
    drag?.move?.([sample(10, 0)]);
    expect(shapes(store)[0]).toMatchObject({ type: "stroke", points: [0, 0, 10, 0] });
  });

  it("adds points as it moves, and skips points that are too close", () => {
    const { store, start } = setup();
    const drag = start(sample(0, 0));
    drag?.move?.([sample(10, 0), sample(10.2, 0), sample(20, 0)]);
    expect(shapes(store)[0]).toMatchObject({ points: [0, 0, 10, 0, 20, 0] });
  });

  it("minDistance changes how close is too close", () => {
    const { store, start } = setup({ strokeStyle: "#000", lineWidth: 2, minDistance: 5 });
    const drag = start(sample(0, 0));
    drag?.move?.([sample(3, 0), sample(6, 0)]);
    expect(shapes(store)[0]).toMatchObject({ points: [0, 0, 6, 0] });
  });

  it("with a pen, the width follows the average pressure when it ends (the release point is not added)", () => {
    const { store, start } = setup();
    const drag = start(pen(0, 0, 1));
    expect(shapes(store)[0]?.style.lineWidth).toBe(6);
    drag?.move?.([pen(10, 0, 1)]);
    drag?.end?.(pen(30, 0, 0));
    const [s] = shapes(store);
    expect(s?.style.lineWidth).toBe(9.6);
    expect(s).toMatchObject({ d: "M0 0l10 0" });
  });

  it("cancel leaves no stroke and no undo history", () => {
    const { store, start } = setup();
    const drag = start(sample(0, 0));
    drag?.move?.([sample(10, 0)]);
    drag?.cancel?.();
    expect(shapes(store)).toHaveLength(0);
    expect(store.steps).toEqual([]);
  });

  it("does not throw when the stroke is deleted during the drag", () => {
    const { store, start } = setup();
    const drag = start(pen(0, 0, 0.5));
    const id = shapes(store)[0]?.id as string;
    store.apply({ op: "delete", id });
    expect(() => {
      drag?.move?.([pen(10, 0, 0.5)]);
      drag?.end?.(pen(20, 0, 0));
    }).not.toThrow();
    expect(shapes(store)).toHaveLength(0);
    // After the delete, it wrote nothing more
    expect(store.steps.flat().at(-1)).toEqual({ op: "delete", id });
  });

  it("one stroke is one undo step, however many moves", () => {
    const { store, start } = setup();
    const drag = start(sample(0, 0));
    drag?.move?.([sample(10, 0)]);
    drag?.move?.([sample(20, 0)]);
    drag?.end?.(sample(30, 0));
    const [s] = shapes(store);
    const style = { strokeStyle: "#112233", lineWidth: 6, lineCap: "round", lineJoin: "round" };
    expect(store.steps).toEqual([
      [
        {
          op: "put",
          shape: {
            type: "stroke",
            id: s?.id,
            z: expect.stringMatching(Z_FORMAT),
            points: [0, 0],
            style,
          },
        },
        { op: "append", id: s?.id, points: [10, 0] },
        { op: "append", id: s?.id, points: [20, 0] },
        { op: "append", id: s?.id, points: [30, 0] },
        { op: "put", shape: { type: "path", id: s?.id, z: s?.z, d: expect.any(String), style } },
      ],
    ]);
  });
});

describe("penTool options have defaults", () => {
  it("penTool() draws a black line, 2 wide", () => {
    const store = fakeStore();
    toolOn(penTool(), store).press(sample(5, 6))?.end?.(sample(20, 6));
    expect(shapes(store)[0]).toMatchObject({
      type: "path",
      style: { strokeStyle: "#000", lineWidth: 2, lineCap: "round", lineJoin: "round" },
    });
  });

  it("an option that is left out takes its default", () => {
    const width = setup({ lineWidth: 6 });
    width.start(sample(0, 0))?.end?.(sample(10, 0));
    expect(shapes(width.store)[0]?.style).toMatchObject({ strokeStyle: "#000", lineWidth: 6 });

    const color = setup({ strokeStyle: "#c33" });
    color.start(sample(0, 0))?.end?.(sample(10, 0));
    expect(shapes(color.store)[0]?.style).toMatchObject({ strokeStyle: "#c33", lineWidth: 2 });
  });

  it("the default width also follows the pressure of a pen", () => {
    const { store, start } = setup({});
    const drag = start(pen(0, 0, 1));
    drag?.move?.([pen(10, 0, 1)]);
    drag?.end?.(pen(30, 0, 0));
    expect(shapes(store)[0]?.style.lineWidth).toBe(3.2);
  });

  it("every option is optional, and so is the options object", () => {
    expectTypeOf<Record<never, never>>().toExtend<PenToolOptions>();
    expectTypeOf(penTool).toBeCallableWith();
    expectTypeOf(penTool).toBeCallableWith({ lineWidth: 6 });
  });
});

describe("option names follow the ctx properties", () => {
  it("rejects the old `color` and `width` names at compile time", () => {
    // @ts-expect-error `color` and `width` are not options any more; use `strokeStyle` and `lineWidth`
    const tool = penTool({ color: "#111", width: 4 });
    expect(typeof tool).toBe("function");
  });
});

describe("penTool and the drawing's color and width", () => {
  const drawn = (tool: ReturnType<typeof penTool>, env: Partial<Env> = {}): Shape => {
    const store = fakeStore();
    const drag = toolOn(tool, store, env).press(sample(10, 10));
    drag?.move?.([sample(40, 50)]);
    drag?.end?.(sample(60, 70));
    return Object.values(store.getScene().shapes)[0] as Shape;
  };
  const drawing = { color: () => "#e03131", lineWidth: () => 7 };

  it("without options, takes the color and the width from the env", () => {
    expect(drawn(penTool(), drawing).style).toMatchObject({
      strokeStyle: "#e03131",
      lineWidth: 7,
    });
  });

  it("with options, keeps its own color and width", () => {
    expect(drawn(penTool({ strokeStyle: "#111", lineWidth: 3 }), drawing).style).toMatchObject({
      strokeStyle: "#111",
      lineWidth: 3,
    });
    expect(drawn(penTool({ strokeStyle: "#111" }), drawing).style).toMatchObject({
      strokeStyle: "#111",
      lineWidth: 7,
    });
  });

  it("without options and without an env that has them, draws black, 2 wide", () => {
    expect(drawn(penTool()).style).toMatchObject({ strokeStyle: "#000", lineWidth: 2 });
  });

  it("reads them when the drag starts, not when the tool is made or the drag ends", () => {
    let color = "#111111";
    const tool = penTool();
    color = "#222222";
    expect(drawn(tool, { color: () => color }).style.strokeStyle).toBe("#222222");

    const store = fakeStore();
    const drag = toolOn(tool, store, { color: () => color }).press(sample(10, 10));
    color = "#333333";
    drag?.move?.([sample(40, 50)]);
    drag?.end?.(sample(60, 70));
    expect(Object.values(store.getScene().shapes)[0]?.style.strokeStyle).toBe("#222222");
  });

  it("fills the line with env.fill, read when the drag starts, while it is drawn and once it ends", () => {
    let fill: string | null = "#ffd43b";
    const store = fakeStore();
    const drag = toolOn(penTool(), store, { fill: () => fill }).press(sample(10, 10));
    fill = "#e03131";
    drag?.move?.([sample(40, 50)]);
    const line = () => Object.values(store.getScene().shapes)[0] as Shape;
    expect(line()).toMatchObject({ type: "stroke", style: { fillStyle: "#ffd43b" } });
    drag?.end?.(sample(60, 70));
    expect(line()).toMatchObject({ type: "path", style: { fillStyle: "#ffd43b" } });
  });

  it("leaves the line unfilled when env.fill is null or missing", () => {
    expect(drawn(penTool(), { fill: () => null }).style).not.toHaveProperty("fillStyle");
    expect(drawn(penTool()).style).not.toHaveProperty("fillStyle");
  });
});

describe("a line drawn with penTool, once it ends", () => {
  const LINE_WIDTH = 10;
  const drawWave = (start: ReturnType<typeof setup>["start"]) => {
    const drag = start(sample(100, 300));
    for (let x = 120; x <= 700; x += 20) drag?.move?.([sample(x, 300 + 80 * Math.sin(x / 60))]);
    drag?.end?.(sample(700, 300));
  };

  it("is a path of M and relative curves, with no points and no pressures, and one undo removes it", () => {
    const { store, start } = setup({ strokeStyle: "#111111", lineWidth: LINE_WIDTH });
    drawWave(start);
    const lines = shapes(store);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.type).toBe("path");
    expect(lines[0]).toMatchObject({ d: expect.stringMatching(/^M-?[\d.]+ -?[\d.]+[cl]/) });
    expect(lines[0]).not.toHaveProperty("points");
    expect(lines[0]).not.toHaveProperty("pressures");
    expect(store.steps).toHaveLength(1);
    store.undo();
    expect(shapes(store)).toHaveLength(0);
  });

  it("keeps the width that the average pressure of a pen made", () => {
    const { store, start } = setup({ strokeStyle: "#111111", lineWidth: LINE_WIDTH });
    const drag = start(pen(100, 100, 0.2));
    drag?.move?.([pen(300, 100, 0.6)]);
    drag?.move?.([pen(500, 120, 1)]);
    drag?.end?.(pen(700, 100, 0));
    const average = (0.2 + 0.6 + 1) / 3;
    expect(shapes(store)[0]?.style.lineWidth).toBe(
      Math.round(LINE_WIDTH * (0.4 + 1.2 * average) * 100) / 100,
    );
  });

  it("starts and ends where the pointer did", () => {
    const { store, start } = setup({ strokeStyle: "#111111", lineWidth: LINE_WIDTH });
    drawWave(start);
    const [line] = shapes(store);
    expect(line).toMatchObject({ d: expect.stringMatching(/^M100 300[cl]/) });
    expect(endOf(line)).toEqual([700, 300]);
  });
});

describe("a tap with penTool", () => {
  it("is a path that ends with l0.01 0", () => {
    const { store, start } = setup({ strokeStyle: "#111111", lineWidth: 10 });
    start(sample(300, 200))?.end?.(sample(300, 200));
    const [dot] = shapes(store);
    expect(dot?.type).toBe("path");
    expect(dot).toMatchObject({ d: expect.stringMatching(/l0\.01 0$/) });
  });
});
