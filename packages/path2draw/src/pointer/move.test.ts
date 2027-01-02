import { describe, expect, it } from "vitest";
import { fakeStore, type Shape } from "../../testing/fake-store.ts";
import { type Env, sample, toolOn, toolParts } from "../../testing/tool.ts";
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

const square = (id: string, x: number): Shape => ({
  type: "path",
  id,
  z: id,
  d: `M${x} 0H${x + 30}V30H${x}Z`,
  style: { fillStyle: "#000" },
});

describe("the boxes moveTool draws around the selected shapes", () => {
  type Rect = [x: number, y: number, width: number, height: number];

  function drawn(options: Parameters<typeof moveTool>[0], selection: string[]) {
    const rects: { rect: Rect; dashed: boolean; color: string }[] = [];
    let dash: number[] = [];
    const ctx = {
      strokeStyle: "",
      save() {},
      restore() {},
      transform() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      rect() {},
      fill() {},
      stroke() {},
      setLineDash(next: number[]) {
        dash = next;
      },
      strokeRect(...rect: Rect) {
        rects.push({ rect, dashed: dash.length > 0, color: this.strokeStyle });
      },
    };
    const env = { selection: () => selection, unitsPerPixel: () => 1 };
    toolParts(moveTool(options)).overlay?.(
      ctx as unknown as CanvasRenderingContext2D,
      () => fakeStore([square("a", 0), square("b", 50), square("c", 100)]).getScene(),
      env,
    );
    return { solid: rects.filter((r) => !r.dashed), dashed: rects.filter((r) => r.dashed) };
  }

  it("are one solid box for each of several shapes, inside the dashed frame", () => {
    const { solid, dashed } = drawn({ frame: "#f00" }, ["a", "c"]);
    expect(solid).toEqual([
      { rect: [-1, -1, 32, 32], dashed: false, color: "#f00" },
      { rect: [99, -1, 32, 32], dashed: false, color: "#f00" },
    ]);
    expect(dashed).toEqual([{ rect: [-4, -4, 138, 38], dashed: true, color: "#f00" }]);
  });

  it("are none for one shape, which has the dashed frame alone", () => {
    const { solid, dashed } = drawn({}, ["a"]);
    expect(solid).toHaveLength(0);
    expect(dashed).toHaveLength(1);
  });

  it("are none with frame: false", () => {
    expect(drawn({ frame: false }, ["a", "b"])).toEqual({ solid: [], dashed: [] });
  });
});

describe("moveTool while it keeps adding", () => {
  const startOf = (shape: Shape) => "abc".indexOf(shape.id) * 50;

  function adding(selection: string[]) {
    const store = fakeStore([square("a", 0), square("b", 50), square("c", 100)]);
    const tool = moveTool();
    toolParts(tool).adding = true;
    const state = { selection };
    const { press } = toolOn(tool, store, {
      hit: {
        test: () => true,
        pick: ({ shapes }, x, y) =>
          y > 30
            ? undefined
            : Object.values(shapes).find((s) => x >= startOf(s) && x <= startOf(s) + 30),
      },
      select: (ids) => {
        state.selection = [...(ids as unknown as string[])];
      },
      selected: () => null,
      selection: () => state.selection,
    });
    const tap = (x: number, y = 5) => press(sample(x, y))?.end?.(sample(x, y));
    return { store, state, press, tap };
  }

  it("adds the pressed shape, and takes it out when it is pressed again", () => {
    const t = adding(["a"]);
    t.tap(65);
    expect(t.state.selection).toEqual(["a", "b"]);
    t.tap(65);
    expect(t.state.selection).toEqual(["a"]);
    expect(t.store.steps).toEqual([]);
  });

  it("takes out a shape that is under a corner handle, which still resizes when it is dragged", () => {
    const t = adding(["a", "b"]);
    t.tap(78, 28);
    expect(t.state.selection).toEqual(["a"]);
    t.state.selection = ["a", "b"];
    const drag = t.press(sample(84, 34));
    drag?.end?.(sample(184, 74));
    expect(t.state.selection).toEqual(["a", "b"]);
    expect(t.store.steps).toHaveLength(1);
  });

  it("keeps the selection on a press on nothing, and adds what a box touches", () => {
    const t = adding(["a"]);
    t.tap(90, 60);
    expect(t.state.selection).toEqual(["a"]);
    t.press(sample(90, 60))?.end?.(sample(110, 5));
    expect(t.state.selection).toEqual(["a", "c"]);
  });

  it("moves all of them by a drag from one of them, and takes none out", () => {
    const t = adding(["a", "b"]);
    t.press(sample(15, 15))?.end?.(sample(35, 25));
    expect(t.state.selection).toEqual(["a", "b"]);
    expect(t.store.steps).toHaveLength(1);
  });

  it("changes nothing when the press is cancelled, as when a second finger comes down", () => {
    const t = adding(["a", "b"]);
    for (const x of [115, 5]) {
      t.press(sample(x, 5))?.cancel?.();
      expect(t.state.selection).toEqual(["a", "b"]);
    }
  });
});
