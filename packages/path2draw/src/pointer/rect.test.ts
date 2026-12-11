import { describe, expect, expectTypeOf, it } from "vitest";
import { fakeStore, type Shape, Z_FORMAT } from "../../testing/fake-store.ts";
import { type Env, sample, toolOn } from "../../testing/tool.ts";
import { rectTool } from "./rect.ts";

function setup() {
  const store = fakeStore();
  const { drafts, press } = toolOn(rectTool({ strokeStyle: "#112233", lineWidth: 4 }), store);
  return { store, drafts, start: press };
}

const shapes = (s: ReturnType<typeof setup>["store"]) => Object.values(s.getScene().shapes);

describe("rectTool", () => {
  it.each([
    ["from the top left", [10, 20, 40, 60], "M10 20L40 20L40 60L10 60Z"],
    ["from the bottom right", [40, 60, 10, 20], "M40 60L10 60L10 20L40 20Z"],
    ["from the top right", [40, 20, 10, 60], "M40 20L10 20L10 60L40 60Z"],
    ["from the bottom left", [10, 60, 40, 20], "M10 60L40 60L40 20L10 20Z"],
  ] as const)("%s, the path data covers the dragged area", (_name, [x0, y0, x1, y1], d) => {
    const { store, start } = setup();
    const drag = start(sample(x0, y0));
    drag?.end?.(sample(x1, y1));
    expect(shapes(store)[0]).toMatchObject({
      type: "path",
      d,
      style: { strokeStyle: "#112233", lineWidth: 4, lineJoin: "round" },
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
            d: "M10 10L60 10L60 50L10 50Z",
            style: { strokeStyle: "#112233", lineWidth: 4, lineJoin: "round" },
          },
        },
      ],
    ]);
  });

  it("writes nothing when too small", () => {
    const { store, drafts, start } = setup();
    const drag = start(sample(10, 10));
    drag?.move?.([sample(11, 11)]);
    drag?.end?.(sample(11, 11));
    expect(drafts.flat()).toEqual([]);
    expect(store.steps).toEqual([]);
  });

  it("rectTool() draws a black outline, 2 wide; an option that is left out takes its default", () => {
    const draw = (tool: ReturnType<typeof rectTool>) => {
      const store = fakeStore();
      toolOn(tool, store).press(sample(10, 20))?.end?.(sample(40, 60));
      return Object.values(store.getScene().shapes)[0]?.style;
    };
    expect(draw(rectTool())).toEqual({ strokeStyle: "#000", lineWidth: 2, lineJoin: "round" });
    expect(draw(rectTool({ lineWidth: 6 }))).toMatchObject({ strokeStyle: "#000", lineWidth: 6 });
    expect(draw(rectTool({ strokeStyle: "#36c" }))).toMatchObject({
      strokeStyle: "#36c",
      lineWidth: 2,
    });
  });

  it("cancel leaves nothing", () => {
    const { store, drafts, start } = setup();
    const drag = start(sample(10, 10));
    drag?.move?.([sample(50, 50)]);
    drag?.cancel?.();
    expect(shapes(store)).toHaveLength(0);
    expect(drafts.at(-1)).toEqual([]);
  });
});

describe("rectTool and the drawing's color and width", () => {
  const drawn = (tool: ReturnType<typeof rectTool>, env: Partial<Env> = {}): Shape => {
    const store = fakeStore();
    const drag = toolOn(tool, store, env).press(sample(10, 10));
    drag?.move?.([sample(40, 50)]);
    drag?.end?.(sample(60, 70));
    return Object.values(store.getScene().shapes)[0] as Shape;
  };
  const drawing = { color: () => "#e03131", lineWidth: () => 7 };

  it("without options, takes the color and the width from the env", () => {
    expect(drawn(rectTool(), drawing).style).toMatchObject({
      strokeStyle: "#e03131",
      lineWidth: 7,
    });
  });

  it("with options, keeps its own color and width", () => {
    expect(drawn(rectTool({ strokeStyle: "#111", lineWidth: 3 }), drawing).style).toMatchObject({
      strokeStyle: "#111",
      lineWidth: 3,
    });
    expect(drawn(rectTool({ strokeStyle: "#111" }), drawing).style).toMatchObject({
      strokeStyle: "#111",
      lineWidth: 7,
    });
  });

  it("without options and without an env that has them, draws black, 2 wide", () => {
    expect(drawn(rectTool()).style).toMatchObject({ strokeStyle: "#000", lineWidth: 2 });
  });

  it("reads them when the drag starts, not when the tool is made or the drag ends", () => {
    let color = "#111111";
    const tool = rectTool();
    color = "#222222";
    expect(drawn(tool, { color: () => color }).style.strokeStyle).toBe("#222222");

    const store = fakeStore();
    const drag = toolOn(tool, store, { color: () => color }).press(sample(10, 10));
    color = "#333333";
    drag?.move?.([sample(40, 50)]);
    drag?.end?.(sample(60, 70));
    expect(Object.values(store.getScene().shapes)[0]?.style.strokeStyle).toBe("#222222");
  });

  it("applies env.fill", () => {
    expect(drawn(rectTool(), { fill: () => "#ffd43b" }).style.fillStyle).toBe("#ffd43b");
  });
});

describe("rectTool and Shift", () => {
  const dOf = (from: [number, number], to: [number, number], shiftKey = false) => {
    const store = fakeStore([], { width: 400, height: 400 });
    const drag = toolOn(rectTool(), store).press(sample(...from));
    drag?.move?.([sample(...to, { event: { shiftKey } })]);
    drag?.end?.(sample(...to, { event: { shiftKey } }));
    const [shape] = Object.values(store.getScene().shapes);
    return shape?.type === "path" ? shape.d : undefined;
  };

  it("writes the same path as before without Shift, however round the box is", () => {
    expect(dOf([10, 20], [40, 60])).toBe("M10 20L40 20L40 60L10 60Z");
    expect(dOf([10, 10], [110, 102])).toBe("M10 10L110 10L110 102L10 102Z");
  });

  it("with Shift draws a square of the longer side, in the direction of the drag", () => {
    expect(dOf([10, 20], [40, 30], true)).toBe("M10 20L40 20L40 50L10 50Z");
    expect(dOf([40, 60], [10, 50], true)).toBe("M40 60L10 60L10 30L40 30Z");
  });
});

describe("rectTool fillStyle and env.fill", () => {
  it("follows env.fill and options.fillStyle", () => {
    const fill = { fill: () => "#ffd43b" };
    const drawn = (tool: ReturnType<typeof rectTool>) => {
      const store = fakeStore();
      const { drafts, press } = toolOn(tool, store, fill);
      const drag = press(sample(10, 20));
      drag?.move?.([sample(80, 70)]);
      drag?.end?.(sample(80, 70));
      return { drafts, style: Object.values(store.getScene().shapes)[0]?.style };
    };
    const withEnv = drawn(rectTool());
    expect(withEnv.style?.fillStyle).toBe("#ffd43b");
    expect(withEnv.drafts.find((p) => p.length > 0)?.[0]).toMatchObject({
      op: "put",
      shape: { style: { fillStyle: "#ffd43b" } },
    });
    expect(drawn(rectTool({ fillStyle: "#f00" })).style?.fillStyle).toBe("#f00");
    expect(drawn(rectTool({ fillStyle: null })).style).not.toHaveProperty("fillStyle");
  });
});

describe("rectTool options", () => {
  it("rejects the old `color` and `width` names at compile time", () => {
    // @ts-expect-error `color` and `width` are not options any more; use `strokeStyle` and `lineWidth`
    const rect = rectTool({ color: "#111", width: 4 });
    expect(typeof rect).toBe("function");
  });

  it("every option is optional, and so is the options object", () => {
    expectTypeOf(rectTool).toBeCallableWith();
    expectTypeOf<Record<never, never>>().toExtend<NonNullable<Parameters<typeof rectTool>[0]>>();
  });
});
