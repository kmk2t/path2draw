import { describe, expect, it } from "vitest";
import { fakeStore, type Shape } from "../../testing/fake-store.ts";
import { type Env, sample, toolOn } from "../../testing/tool.ts";
import { editTool, handlesOf } from "./edit.ts";

const line = (): Shape => ({
  type: "path",
  id: "a",
  z: "a",
  d: "M0 0L10 10",
  style: { strokeStyle: "#000", lineWidth: 2 },
});

function press(env: Partial<Env> = {}) {
  const store = fakeStore([line()]);
  const hit = {
    test: () => true,
    pick: (scene: { shapes: Record<string, Shape> }) => scene.shapes.a,
  };
  const drag = toolOn(editTool(), store, {
    hit,
    select: () => {},
    selected: () => null,
    ...env,
  }).press(sample(5, 5, { event: { timeStamp: 0 } }));
  return { store, drag };
}

describe("editTool moving a shape that was not selected", () => {
  it("writes the transform of the pressed shape as one step", () => {
    const { store, drag } = press();
    drag?.move?.([sample(25, 30)]);
    drag?.end?.(sample(25, 30));
    expect(store.steps).toEqual([
      [{ op: "update", id: "a", props: { transform: [1, 0, 0, 1, 20, 25] } }],
    ]);
  });

  it("writes nothing when someone else changed the shape during the press", () => {
    const { store, drag } = press();
    drag?.move?.([sample(25, 30)]);
    store.apply({ op: "update", id: "a", props: { style: { strokeStyle: "#f00" } } });
    const steps = store.steps.length;
    drag?.end?.(sample(25, 30));
    expect(store.steps).toHaveLength(steps);
  });

  it("writes nothing when env.touchable refuses the shape at release", () => {
    let frozen = false;
    const { store, drag } = press({ touchable: () => !frozen });
    drag?.move?.([sample(25, 30)]);
    frozen = true;
    drag?.end?.(sample(25, 30));
    expect(store.steps).toEqual([]);
  });
});

describe("handlesOf", () => {
  const box = (more: Partial<Shape>): Shape =>
    ({ type: "path", id: "a", z: "a", d: "M0 0H40V30H0Z", style: {}, ...more }) as Shape;

  it("gives handles to a plain rectangle", () => {
    expect(handlesOf(box({ style: { fillStyle: "#123" } }), 1)).not.toBeNull();
  });

  it("gives none to a text or to an image: their box is moved, and two fingers resize it", () => {
    const text = { value: "a", size: 10, family: "serif" } as const;
    const image = { src: "data:image/png;base64,AAAA", width: 40, height: 30 };
    expect(handlesOf(box({ text }), 1)).toBeNull();
    expect(handlesOf(box({ image }), 1)).toBeNull();
  });
});

describe("editTool options", () => {
  it("throws a TypeError for a textLabel that is not a string", () => {
    expect(() => editTool({ textLabel: 1 as unknown as string })).toThrow(
      new TypeError("editTool: textLabel must be a string"),
    );
    expect(() => editTool({ textLabel: "Words" })).not.toThrow();
  });
});
