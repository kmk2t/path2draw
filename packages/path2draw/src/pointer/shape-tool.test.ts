import { describe, expect, it } from "vitest";
import { fakeStore, type PathShape } from "../../testing/fake-store.ts";
import { type Env, sample, toolOn } from "../../testing/tool.ts";
import { shapeTool } from "./shape-tool.ts";

function setup(env: Partial<Env> = {}) {
  const store = fakeStore([], { width: 800, height: 600 });
  const use = (tool: ReturnType<typeof shapeTool>) => {
    const { press } = toolOn(tool, store, env);
    return (from: [number, number], to: [number, number]) => {
      const drag = press(sample(...from));
      drag?.move?.([sample(...to)]);
      drag?.end?.(sample(...to));
    };
  };
  const shapes = () => Object.values(store.getScene().shapes) as PathShape[];
  const commands = (shape: PathShape | undefined) => shape?.d.replace(/[^a-z]/gi, "");
  return { store, use, shapes, commands };
}

describe("shapeTool", () => {
  it("draws a rectangle without options, and the shape its `shape` option names", () => {
    const { use, shapes, commands } = setup();
    use(shapeTool())([100, 100], [300, 200]);
    use(shapeTool({ shape: "rect" }))([100, 300], [300, 400]);
    use(shapeTool({ shape: "roundRect" }))([400, 100], [600, 200]);
    use(shapeTool({ shape: "ellipse" }))([400, 300], [600, 400]);

    expect(shapes().map(commands)).toEqual(["MLLLZ", "MLLLZ", "MLALALALAZ", "MAAZ"]);
    expect(shapes()[0]?.d).toBe("M100 100L300 100L300 200L100 200Z");
  });

  it("takes the color, the width and the smallest size with any shape", () => {
    const { use, shapes } = setup();
    const drag = use(
      shapeTool({ shape: "ellipse", strokeStyle: "#36c", lineWidth: 6, minSize: 50 }),
    );
    drag([100, 100], [130, 130]);
    expect(shapes()).toHaveLength(0);
    drag([100, 100], [300, 200]);
    expect(shapes()[0]?.style).toMatchObject({ strokeStyle: "#36c", lineWidth: 6 });
  });

  it("throws a TypeError for a shape it does not have", () => {
    expect(() => shapeTool({ shape: "star" as "rect" })).toThrow(TypeError);
    expect(() => shapeTool({ shape: "star" as "rect" })).toThrow(
      'shapeTool: shape must be "rect", "roundRect" or "ellipse"',
    );
  });

  it.each(["rect", "roundRect", "ellipse"] as const)(
    "applies the fill of the drawing (env.fill) and fillStyle overrides for %s",
    (shape) => {
      const { use, shapes } = setup({ fill: () => "#ffd43b" });
      use(shapeTool({ shape }))([100, 100], [200, 200]);
      expect(shapes()[0]?.style.fillStyle).toBe("#ffd43b");

      use(shapeTool({ shape, fillStyle: "#f00" }))([250, 100], [350, 200]);
      expect(shapes()[1]?.style.fillStyle).toBe("#f00");

      use(shapeTool({ shape, fillStyle: null }))([400, 100], [500, 200]);
      expect(shapes()[2]?.style.fillStyle).toBeUndefined();
    },
  );
});
