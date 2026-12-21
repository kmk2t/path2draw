import { describe, expect, it } from "vitest";
import { fakeStore, type Shape } from "../../testing/fake-store.ts";
import { type Env, sample, toolOn } from "../../testing/tool.ts";
import { moveTool } from "./move.ts";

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
  const drag = toolOn(moveTool(), store, {
    hit,
    select: () => {},
    selected: () => null,
    selection: () => [],
    ...env,
  }).press(sample(5, 5));
  return { store, drag };
}

describe("moveTool on a text", () => {
  it("moves it by its transform and keeps its text and its box", () => {
    const text: Shape = {
      type: "path",
      id: "a",
      z: "a",
      d: "M0 0H40V12H0Z",
      style: { fillStyle: "#123" },
      text: { value: "Hello", size: 10, family: "serif" },
    };
    const store = fakeStore([text]);
    const drag = toolOn(moveTool(), store, {
      hit: { test: () => true, pick: (scene) => scene.shapes.a },
      select: () => {},
      selected: () => null,
      selection: () => [],
    }).press(sample(5, 5));
    drag?.move?.([sample(25, 30)]);
    drag?.end?.(sample(25, 30));
    expect(store.getScene().shapes.a).toEqual({ ...text, transform: [1, 0, 0, 1, 20, 25] });
  });
});

describe("moveTool on an image", () => {
  it("moves it by its transform and keeps its image and its box", () => {
    const image: Shape = {
      type: "path",
      id: "a",
      z: "a",
      d: "M0 0H40V30H0Z",
      style: {},
      image: { src: "data:image/png;base64,AAAA", width: 40, height: 30 },
    };
    const store = fakeStore([image]);
    const drag = toolOn(moveTool(), store, {
      hit: { test: () => true, pick: (scene) => scene.shapes.a },
      select: () => {},
      selected: () => null,
      selection: () => [],
    }).press(sample(5, 5));
    drag?.move?.([sample(25, 30)]);
    drag?.end?.(sample(25, 30));
    expect(store.getScene().shapes.a).toEqual({ ...image, transform: [1, 0, 0, 1, 20, 25] });
  });
});

describe("moveTool on release", () => {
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
