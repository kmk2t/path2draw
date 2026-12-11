import { describe, expect, expectTypeOf, it } from "vitest";
import { fakeStore } from "../../testing/fake-store.ts";
import { sample, toolOn } from "../../testing/tool.ts";
import { type EraserToolOptions, eraserTool } from "./eraser.ts";

function runDrag(options: Parameters<typeof eraserTool>[0]): void {
  const store = fakeStore([
    {
      type: "path",
      id: "a",
      z: "a",
      d: "M10 10L50 50",
      style: { strokeStyle: "#000", lineWidth: 2 },
    },
  ]);
  const hit = { test: () => false, pick: () => undefined };
  const drag = toolOn(eraserTool(options), store, { hit }).press(sample(10, 10));
  drag?.move?.([sample(50, 50)]);
  drag?.end?.(sample(50, 50));
}

describe("eraserTool radius validation", () => {
  it.each([false, true])("rejects static 0, negative, NaN, and Infinity (part: %s)", (part) => {
    for (const radius of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => eraserTool({ part, radius })).toThrow(RangeError);
    }
    expect(() => eraserTool({ part, radius: "4" as never })).toThrow(TypeError);
  });

  it.each([false, true])(
    "validates dynamic radius callback return values without hanging (part: %s)",
    (part) => {
      for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        expect(() => runDrag({ part, radius: () => bad })).toThrow(RangeError);
      }
      for (const bad of [undefined, null, "8"]) {
        expect(() => runDrag({ part, radius: () => bad as never })).toThrow(TypeError);
      }
      expect(() => runDrag({ part, radius: () => 4 })).not.toThrow();
    },
  );
});

describe("eraserTool options", () => {
  it("every option is optional, and so is the options object", () => {
    expectTypeOf<Record<never, never>>().toExtend<EraserToolOptions>();
    expectTypeOf(eraserTool).toBeCallableWith();
  });
});
