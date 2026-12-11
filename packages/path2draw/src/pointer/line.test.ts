import { describe, expect, it } from "vitest";
import { fakeStore, type Shape, Z_FORMAT } from "../../testing/fake-store.ts";
import { type Env, sample, toolOn } from "../../testing/tool.ts";
import { lineTool } from "./line.ts";

function setup(options: Parameters<typeof lineTool>[0] = {}, env: Partial<Env> = {}) {
  const store = fakeStore();
  const { drafts, press } = toolOn(lineTool(options), store, env);
  return { store, drafts, start: press };
}

const shapes = (s: ReturnType<typeof setup>["store"]) => Object.values(s.getScene().shapes);

describe("lineTool", () => {
  it.each([
    [[10, 20, 40, 60], "M10 20L40 60"],
    [[40, 60, 10, 20], "M40 60L10 20"],
    [[10, 20, 10, 80], "M10 20L10 80"],
  ] as const)("from %j the path data is %s", ([x0, y0, x1, y1], d) => {
    const { store, start } = setup({ strokeStyle: "#112233", lineWidth: 4 });
    start(sample(x0, y0))?.end?.(sample(x1, y1));
    expect(shapes(store)[0]).toMatchObject({
      type: "path",
      d,
      style: { strokeStyle: "#112233", lineWidth: 4, lineCap: "round", lineJoin: "round" },
    });
  });

  it("the draft keeps one id; on release one valid put is written as one undo step", () => {
    const { store, drafts, start } = setup();
    const drag = start(sample(10, 10));
    drag?.move?.([sample(30, 30)]);
    drag?.move?.([sample(50, 40)]);
    const ids = drafts.flat().map((p) => (p.op === "put" ? p.shape.id : ""));
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(1);
    drag?.end?.(sample(60, 50));
    expect(drafts.at(-1)).toEqual([]);
    expect(store.steps).toEqual([
      [
        {
          op: "put",
          shape: {
            type: "path",
            id: ids[0],
            z: expect.stringMatching(Z_FORMAT),
            d: "M10 10L60 50",
            style: { strokeStyle: "#000", lineWidth: 2, lineCap: "round", lineJoin: "round" },
          },
        },
      ],
    ]);
  });

  it("writes nothing when shorter than minLength, and a press with no move is a tap", () => {
    const { store, drafts, start } = setup();
    const drag = start(sample(10, 10));
    drag?.move?.([sample(11, 11)]);
    drag?.end?.(sample(11, 11));
    expect(drafts.flat()).toEqual([]);
    start(sample(10, 10))?.end?.(sample(10, 10));
    expect(store.steps).toEqual([]);
  });

  it("minLength is a distance, not a size of the box: a diagonal that is long enough is drawn", () => {
    const { store, start } = setup({ minLength: 2 });
    start(sample(10, 10))?.end?.(sample(11.5, 11.5));
    expect(shapes(store)).toHaveLength(1);
    const long = setup({ minLength: 10 });
    long.start(sample(10, 10))?.end?.(sample(15, 15));
    expect(shapes(long.store)).toHaveLength(0);
  });

  it("lineTool() draws black, 2 wide, with round ends; an option that is left out takes its default", () => {
    const draw = (options?: Parameters<typeof lineTool>[0]) => {
      const { store, start } = setup(options);
      start(sample(10, 20))?.end?.(sample(40, 60));
      return shapes(store)[0]?.style;
    };
    expect(draw()).toEqual({
      strokeStyle: "#000",
      lineWidth: 2,
      lineCap: "round",
      lineJoin: "round",
    });
    expect(draw({ lineCap: "butt" })).toMatchObject({ lineCap: "butt", lineWidth: 2 });
    expect(draw({ lineWidth: 6 })).toMatchObject({ strokeStyle: "#000", lineWidth: 6 });
  });

  it("the line goes on top of what is there", () => {
    const { store, start } = setup();
    start(sample(10, 10))?.end?.(sample(50, 50));
    start(sample(10, 80))?.end?.(sample(50, 90));
    const [a, b] = shapes(store);
    expect((b?.z as string) > (a?.z as string)).toBe(true);
  });

  it("cancel leaves nothing", () => {
    const { store, drafts, start } = setup();
    const drag = start(sample(10, 10));
    drag?.move?.([sample(50, 50)]);
    drag?.cancel?.();
    expect(drafts.at(-1)).toEqual([]);
    expect(store.steps).toEqual([]);
  });
});

describe("lineTool and the drawing's color and width", () => {
  const drawn = (tool: ReturnType<typeof lineTool>, env: Partial<Env> = {}): Shape => {
    const store = fakeStore();
    const drag = toolOn(tool, store, env).press(sample(10, 10));
    drag?.move?.([sample(40, 50)]);
    drag?.end?.(sample(60, 70));
    return Object.values(store.getScene().shapes)[0] as Shape;
  };
  const drawing = { color: () => "#e03131", lineWidth: () => 7 };

  it("without options, takes the color and the width from the env", () => {
    expect(drawn(lineTool(), drawing).style).toMatchObject({
      strokeStyle: "#e03131",
      lineWidth: 7,
    });
  });

  it("with options, keeps its own color and width", () => {
    expect(drawn(lineTool({ strokeStyle: "#111", lineWidth: 3 }), drawing).style).toMatchObject({
      strokeStyle: "#111",
      lineWidth: 3,
    });
    expect(drawn(lineTool({ strokeStyle: "#111" }), drawing).style).toMatchObject({
      strokeStyle: "#111",
      lineWidth: 7,
    });
  });

  it("without options and without an env that has them, draws black, 2 wide", () => {
    expect(drawn(lineTool()).style).toMatchObject({ strokeStyle: "#000", lineWidth: 2 });
  });

  it("reads them when the drag starts, not when the tool is made or the drag ends", () => {
    let color = "#111111";
    const tool = lineTool();
    color = "#222222";
    expect(drawn(tool, { color: () => color }).style.strokeStyle).toBe("#222222");

    const store = fakeStore();
    const drag = toolOn(tool, store, { color: () => color }).press(sample(10, 10));
    color = "#333333";
    drag?.move?.([sample(40, 50)]);
    drag?.end?.(sample(60, 70));
    expect(Object.values(store.getScene().shapes)[0]?.style.strokeStyle).toBe("#222222");
  });

  it("ignores env.fill", () => {
    expect(drawn(lineTool(), { fill: () => "#ffd43b" }).style.fillStyle).toBeUndefined();
  });
});

describe("lineTool: drags one after another", () => {
  const STYLE = { strokeStyle: "#1d4ed8", lineWidth: 12 };

  it("the draft shows while the pointer moves, and the release makes it one undo step", () => {
    const { store, drafts, start } = setup(STYLE);
    const drag = start(sample(100, 300));
    expect(shapes(store)).toHaveLength(0);
    drag?.move?.([sample(400, 300)]);
    expect(shapes(store)).toHaveLength(0);
    expect(drafts.at(-1)).toMatchObject([{ op: "put", shape: { d: "M100 300L400 300" } }]);
    drag?.move?.([sample(600, 300)]);
    expect(drafts.at(-1)).toMatchObject([{ op: "put", shape: { d: "M100 300L600 300" } }]);
    drag?.end?.(sample(600, 300));
    expect(shapes(store)).toHaveLength(1);
    expect(store.steps).toHaveLength(1);
    store.undo();
    expect(shapes(store)).toHaveLength(0);
  });

  it("a line shorter than minLength, and a tap, write nothing", () => {
    const { store, start } = setup({ ...STYLE, minLength: 10 });
    start(sample(100, 100))?.end?.(sample(105, 105));
    start(sample(100, 100))?.end?.(sample(100, 100));
    expect(shapes(store)).toHaveLength(0);
    expect(store.steps).toEqual([]);
    start(sample(100, 100))?.end?.(sample(110, 100));
    expect(shapes(store)).toHaveLength(1);
  });

  it("a cancelled drag writes nothing and clears the draft", () => {
    const { store, drafts, start } = setup(STYLE);
    const drag = start(sample(100, 300));
    drag?.move?.([sample(500, 300)]);
    expect(drafts.at(-1)).toHaveLength(1);
    drag?.cancel?.();
    expect(drafts.at(-1)).toEqual([]);
    expect(shapes(store)).toHaveLength(0);
    expect(store.steps).toEqual([]);
  });

  it.each([
    ["mouse", null],
    ["pen", 0.5],
    ["touch", null],
  ] as const)("a %s draws a line", (pointerType, pressure) => {
    const { store, start } = setup(STYLE);
    const drag = start(sample(100, 100, { pointerType, pressure }));
    drag?.move?.([sample(500, 100, { pointerType, pressure })]);
    drag?.end?.(sample(500, 100, { pointerType, pressure }));
    expect(shapes(store)).toHaveLength(1);
    expect(shapes(store)[0]).toMatchObject({ d: "M100 100L500 100" });
  });

  it("the line is on top of the shapes that are there", () => {
    const below: Shape = {
      id: "below",
      type: "path",
      z: "V",
      d: "M0 300L800 300",
      style: { strokeStyle: "#e00000", lineWidth: 20 },
    };
    const store = fakeStore([below], { width: 800, height: 600 });
    const { press } = toolOn(lineTool(STYLE), store);
    press(sample(400, 100))?.end?.(sample(400, 500));
    const drawn = shapes(store).find((s) => s.id !== "below");
    expect((drawn?.z as string) > below.z).toBe(true);
  });
});
