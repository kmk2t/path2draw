import { describe, expect, expectTypeOf, it } from "vitest";
import { fakeStore, type Patch, Z_FORMAT } from "../../testing/fake-store.ts";
import { sample as at, toolOn } from "../../testing/tool.ts";
import { ellipseTool, roundRectTool, type ShapeToolOptions } from "./shapes.ts";

const sample = (x: number, y: number, shiftKey = false) => at(x, y, { event: { shiftKey } });

function drawn(
  tool: unknown,
  from: [number, number],
  to: [number, number],
  shift = false,
  fill?: () => string | null,
) {
  const store = fakeStore([], { width: 400, height: 400 });
  const { drafts, press } = toolOn(tool, store, fill ? { fill } : {});
  const drag = press(sample(...from));
  drag?.move?.([sample(...to, shift)]);
  drag?.end?.(sample(...to, shift));
  const shapes = Object.values(store.getScene().shapes);
  const d = shapes[0] && "d" in shapes[0] ? shapes[0].d : undefined;
  return { store, drafts, shapes, d };
}

const draftD = (drafts: readonly (readonly Patch[])[]) => {
  const last = drafts.filter((p) => p.length > 0).at(-1)?.[0];
  return last?.op === "put" && "d" in last.shape ? last.shape.d : undefined;
};

const NUMBER = "(-?[\\d.]+)";

/** The box of an ellipse written as two half arcs from the right end to the left end and back. */
function ellipseBox(d: string | undefined) {
  const form = new RegExp(
    `^M${NUMBER} ${NUMBER}A${NUMBER} ${NUMBER} 0 0 1 ${NUMBER} \\2A\\3 \\4 0 0 1 \\1 \\2Z$`,
  );
  const [, right, y, rx, ry, left] = (form.exec(d ?? "") ?? []).map(Number);
  if (right === undefined || y === undefined || rx === undefined || ry === undefined) {
    throw new Error(`not an ellipse of two arcs: ${d}`);
  }
  expect(right - (left as number)).toBeCloseTo(rx * 2, 6);
  return { x: right - rx * 2, y: y - ry, width: rx * 2, height: ry * 2 };
}

/** The box of a rounded rectangle: every line and every corner arc starts and ends on its sides. */
function cornersBox(d: string | undefined) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [, , args] of (d ?? "").matchAll(/([MLA])([^MLAZ]*)/g)) {
    const n = (args as string).trim().split(" ").map(Number);
    xs.push(n.at(-2) as number);
    ys.push(n.at(-1) as number);
  }
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

describe("ellipseTool", () => {
  it("writes a closed path of two A arcs that fits the box", () => {
    const { d, shapes } = drawn(
      ellipseTool({ strokeStyle: "#112233", lineWidth: 4 }),
      [10, 20],
      [110, 80],
    );
    expect(d).toBe("M110 50A50 30 0 0 1 10 50A50 30 0 0 1 110 50Z");
    expect(d?.replace(/[^a-z]/gi, "")).toBe("MAAZ");
    expect(shapes[0]).toEqual({
      type: "path",
      id: expect.any(String),
      z: expect.stringMatching(Z_FORMAT),
      d,
      style: { strokeStyle: "#112233", lineWidth: 4, lineJoin: "round" },
    });
  });

  it("has bounds that match the box, from any corner", () => {
    for (const [from, to] of [
      [
        [10, 20],
        [110, 80],
      ],
      [
        [110, 80],
        [10, 20],
      ],
      [
        [110, 20],
        [10, 80],
      ],
    ] as const) {
      const { d } = drawn(ellipseTool(), [...from], [...to]);
      const box = ellipseBox(d);
      expect(box.x).toBeCloseTo(10, 2);
      expect(box.y).toBeCloseTo(20, 2);
      expect(box.width).toBeCloseTo(100, 2);
      expect(box.height).toBeCloseTo(60, 2);
    }
  });

  it("is one undo step, and nothing when too small", () => {
    const { store, shapes } = drawn(ellipseTool(), [10, 10], [60, 40]);
    expect(store.steps).toEqual([[{ op: "put", shape: shapes[0] }]]);
    expect(drawn(ellipseTool(), [10, 10], [11, 11]).store.steps).toEqual([]);
  });

  it("with Shift the box is a square of the longer side, in the direction of the drag", () => {
    const wide = drawn(ellipseTool(), [10, 10], [110, 40], true).d;
    expect(wide).toBe("M110 60A50 50 0 0 1 10 60A50 50 0 0 1 110 60Z");
    const toTopLeft = drawn(ellipseTool(), [110, 110], [60, 10], true).d;
    const box = ellipseBox(toTopLeft);
    expect([box.x, box.y, box.width, box.height]).toEqual([10, 10, 100, 100]);
  });

  it("the draft follows Shift on every move", () => {
    const { drafts } = drawn(ellipseTool(), [10, 10], [110, 40], true);
    expect(draftD(drafts)).toBe("M110 60A50 50 0 0 1 10 60A50 50 0 0 1 110 60Z");
  });

  it("snaps to a circle when the short side is 92% of the long side or more", () => {
    const circle = "M110 60A50 50 0 0 1 10 60A50 50 0 0 1 110 60Z";
    expect(drawn(ellipseTool(), [10, 10], [110, 102]).d).toBe(circle);
    expect(drawn(ellipseTool(), [10, 10], [110, 101]).d).not.toBe(circle);
    expect(drawn(ellipseTool(), [10, 10], [102, 110]).d).toBe(circle);
    expect(draftD(drawn(ellipseTool(), [10, 10], [110, 102]).drafts)).toBe(circle);
  });

  it("is not a circle below the threshold", () => {
    const box = ellipseBox(drawn(ellipseTool(), [10, 10], [110, 90]).d);
    expect([box.width, box.height]).toEqual([100, 80]);
  });
});

describe("roundRectTool", () => {
  it("writes four lines and four A arcs, closed, with no M after the Z", () => {
    const { d, shapes } = drawn(
      roundRectTool({ strokeStyle: "#112233", lineWidth: 4 }),
      [10, 20],
      [110, 80],
    );
    expect(d).toBe(
      "M22 20L98 20A12 12 0 0 1 110 32L110 68A12 12 0 0 1 98 80L22 80A12 12 0 0 1 10 68L10 32A12 12 0 0 1 22 20Z",
    );
    expect(d?.replace(/[^a-z]/gi, "")).toBe("MLALALALAZ");
    expect(shapes[0]).toEqual({
      type: "path",
      id: expect.any(String),
      z: expect.stringMatching(Z_FORMAT),
      d,
      style: { strokeStyle: "#112233", lineWidth: 4, lineJoin: "round" },
    });
  });

  it("rounds the corners by 20% of the shorter side", () => {
    const wide = drawn(roundRectTool(), [0, 0], [200, 50]).d;
    expect(wide).toContain("A10 10 0 0 1");
    const tall = drawn(roundRectTool(), [0, 0], [50, 200]).d;
    expect(tall).toContain("A10 10 0 0 1");
  });

  it("shrinks the corners of a small shape with the box, and still closes", () => {
    const { d } = drawn(roundRectTool(), [10, 10], [15, 13]);
    expect(d?.replace(/[^a-z]/gi, "")).toBe("MLALALALAZ");
    expect(d).toContain("A0.6 0.6 0 0 1");
    const box = cornersBox(d);
    expect([box.x, box.y, box.width, box.height]).toEqual([10, 10, 5, 3]);
  });

  it("has bounds that match the box, from any corner", () => {
    for (const [from, to] of [
      [
        [10, 20],
        [110, 80],
      ],
      [
        [110, 80],
        [10, 20],
      ],
      [
        [110, 20],
        [10, 80],
      ],
      [
        [10, 80],
        [110, 20],
      ],
    ] as const) {
      const { d } = drawn(roundRectTool(), [...from], [...to]);
      expect(d?.replace(/[^a-z]/gi, "")).toBe("MLALALALAZ");
      const box = cornersBox(d);
      expect(box.x).toBeCloseTo(10, 2);
      expect(box.y).toBeCloseTo(20, 2);
      expect(box.width).toBeCloseTo(100, 2);
      expect(box.height).toBeCloseTo(60, 2);
    }
  });

  it("is one undo step, and nothing when too small", () => {
    const { store, shapes } = drawn(roundRectTool(), [10, 10], [60, 40]);
    expect(store.steps).toEqual([[{ op: "put", shape: shapes[0] }]]);
    expect(drawn(roundRectTool(), [10, 10], [11, 11]).store.steps).toEqual([]);
  });

  it("with Shift the box is a square of the longer side, in the direction of the drag", () => {
    const { d } = drawn(roundRectTool(), [10, 10], [110, 40], true);
    const box = cornersBox(d);
    expect([box.x, box.y, box.width, box.height]).toEqual([10, 10, 100, 100]);
    expect(d).toContain("A20 20 0 0 1");
    const toTopLeft = drawn(roundRectTool(), [110, 110], [60, 10], true).d;
    const flipped = cornersBox(toTopLeft);
    expect([flipped.x, flipped.y, flipped.width, flipped.height]).toEqual([10, 10, 100, 100]);
    expect(draftD(drawn(roundRectTool(), [10, 10], [110, 40], true).drafts)).toBe(d);
  });

  it("does not snap a nearly square box to a square (only the ellipse does)", () => {
    const box = cornersBox(drawn(roundRectTool(), [10, 10], [110, 102]).d);
    expect([box.width, box.height]).toEqual([100, 92]);
  });
});

describe("shape fillStyle and env.fill", () => {
  it.each([
    ["roundRectTool", roundRectTool],
    ["ellipseTool", ellipseTool],
  ] as const)("%s follows env.fill and options.fillStyle", (_name, make) => {
    const withEnv = drawn(make(), [10, 20], [80, 70], false, () => "#ffd43b");
    expect(withEnv.shapes[0]?.style.fillStyle).toBe("#ffd43b");
    expect(withEnv.drafts.find((p) => p.length > 0)?.[0]).toMatchObject({
      op: "put",
      shape: { style: { fillStyle: "#ffd43b" } },
    });

    const override = drawn(make({ fillStyle: "#f00" }), [10, 20], [80, 70], false, () => "#ffd43b");
    expect(override.shapes[0]?.style.fillStyle).toBe("#f00");

    const disabled = drawn(make({ fillStyle: null }), [10, 20], [80, 70], false, () => "#ffd43b");
    expect(disabled.shapes[0]?.style).not.toHaveProperty("fillStyle");
  });
});

describe("shape tool options", () => {
  it("every option is optional, and so is the options object", () => {
    expectTypeOf<Record<never, never>>().toExtend<ShapeToolOptions>();
    expectTypeOf(ellipseTool).toBeCallableWith();
    expectTypeOf(roundRectTool).toBeCallableWith();
  });
});
