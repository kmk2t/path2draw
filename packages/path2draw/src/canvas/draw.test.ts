import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Scene, Shape } from "../core/types.ts";
import { drawShapes } from "./draw.ts";

beforeEach(() => vi.stubGlobal("Path2D", class {}));
afterEach(() => vi.unstubAllGlobals());

function recorder() {
  const drawn: string[] = [];
  let current = "";
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, key) => {
      if (key === "fill" || key === "stroke") return () => drawn.push(current);
      return target[key as string] ?? (() => undefined);
    },
    set: (target, key, value) => {
      if (key === "fillStyle" || key === "strokeStyle") current = String(value);
      return Reflect.set(target, key, value);
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

const box = (id: string, x: number, y: number, rest: Partial<Shape> = {}): Shape =>
  ({
    type: "path",
    id,
    z: id,
    d: `M ${x} ${y} h 10 v 10 h -10 Z`,
    style: { fillStyle: id },
    ...rest,
  }) as Shape;
const sceneOf = (...shapes: Shape[]): Scene => ({
  schema: 1,
  width: 1000,
  height: 1000,
  shapes: Object.fromEntries(shapes.map((s) => [s.id, s])),
});

describe("drawShapes with a view", () => {
  const view = { x: 0, y: 0, width: 100, height: 100 };

  it("draws every shape without a view, as before", () => {
    const { ctx, drawn } = recorder();
    drawShapes(ctx, sceneOf(box("a", 0, 0), box("b", 500, 500)));
    expect(drawn).toEqual(["a", "b"]);
  });

  it("draws only the shapes that reach into the view, in the order of z", () => {
    const { ctx, drawn } = recorder();
    const scene = sceneOf(box("c", 95, 95), box("b", 500, 500), box("a", 0, 0), box("d", 101, 0));
    drawShapes(ctx, scene, { view });
    expect(drawn).toEqual(["a", "c"]);
  });

  it("draws a shape outside the view whose line reaches into it", () => {
    const { ctx, drawn } = recorder();
    const thick = box("t", 120, 0, {
      style: { strokeStyle: "t", lineWidth: 50, lineCap: "butt", lineJoin: "bevel" },
    });
    drawShapes(ctx, sceneOf(thick, box("far", 400, 0)), { view });
    expect(drawn).toEqual(["t"]);
  });

  it("draws a shape moved into the view by its transform", () => {
    const { ctx, drawn } = recorder();
    const moved = box("m", 900, 900, { transform: [1, 0, 0, 1, -850, -850] });
    drawShapes(ctx, sceneOf(moved, box("n", 900, 900)), { view });
    expect(drawn).toEqual(["m"]);
  });

  it("draws a shape whose transform is not a number", () => {
    const { ctx, drawn } = recorder();
    const nan = Number.NaN;
    const broken = box("x", 500, 500, { transform: [nan, nan, nan, nan, nan, nan] });
    drawShapes(ctx, sceneOf(broken), { view });
    expect(drawn).toEqual(["x"]);
  });

  it("always draws a shape whose box cannot be told", () => {
    const { ctx, drawn } = recorder();
    drawShapes(ctx, sceneOf(box("z", 0, 0, { d: "M 500 500 Z" } as Partial<Shape>)), { view });
    expect(drawn).toEqual(["z"]);
  });

  it("leaves out a text whose box is outside the view", () => {
    const { ctx, drawn } = recorder();
    drawShapes(ctx, sceneOf(text("far", { transform: [1, 0, 0, 1, 500, 500] })), { view });
    expect(drawn).toEqual([]);
  });
});

type Text = NonNullable<Extract<Shape, { type: "path" }>["text"]>;
const text = (id: string, rest: Partial<Shape> & { text?: Partial<Text> } = {}): Shape =>
  ({
    type: "path",
    id,
    z: id,
    d: "M0 0H40V30H0Z",
    style: { fillStyle: "#123" },
    ...rest,
    text: { value: "Hi\n\nthere", size: 10, family: "serif", ...rest.text },
  }) as Shape;

function textRecorder() {
  const calls: unknown[][] = [];
  const state: Record<string, unknown> = {};
  const ctx = new Proxy(state, {
    get: (target, key) =>
      key in target
        ? target[key as string]
        : (...args: unknown[]) => {
            calls.push([key, ...args]);
          },
    set: (target, key, value) => {
      calls.push([`${String(key)}=`, value]);
      return Reflect.set(target, key, value);
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe("drawShapes of a text", () => {
  it("fills each line in the font of its size and family, left to right from the top-left of the shape, 1.2 × size apart", () => {
    const { ctx, calls } = textRecorder();
    drawShapes(ctx, sceneOf(text("t", { transform: [2, 0, 0, 2, 5, 6] })));
    expect(calls).toEqual([
      ["save"],
      ["transform", 2, 0, 0, 2, 5, 6],
      ["globalAlpha=", 1],
      ["fillStyle=", "#123"],
      ["font=", "10px serif"],
      ["textAlign=", "left"],
      ["textBaseline=", "alphabetic"],
      ["direction=", "ltr"],
      ["fillText", "Hi", 0, 9.5],
      ["fillText", "", 0, 21.5],
      ["fillText", "there", 0, 33.5],
      ["restore"],
    ]);
  });

  it("draws neither its box nor an outline, and nothing without a fill or while hidden", () => {
    const outlined = text("o", { style: { fillStyle: "#123", strokeStyle: "#f00" } });
    const { ctx, calls } = textRecorder();
    drawShapes(ctx, sceneOf(outlined));
    const names = calls.map(([name]) => name);
    expect(names).not.toContain("fill");
    expect(names).not.toContain("stroke");
    expect(names).toContain("fillText");

    const other = textRecorder();
    drawShapes(
      other.ctx,
      sceneOf(text("a", { style: { strokeStyle: "#f00" } }), text("b", { hidden: true })),
    );
    expect(other.calls).toEqual([]);
  });

  it("builds no Path2D of the box", () => {
    vi.stubGlobal(
      "Path2D",
      class {
        constructor() {
          expect.fail("a path was made");
        }
      },
    );
    const { ctx, calls } = textRecorder();
    drawShapes(ctx, sceneOf(text("t")), { cache: new WeakMap() });
    expect(calls.filter(([name]) => name === "fillText")).toHaveLength(3);
  });
});

describe("drawShapes of an image", () => {
  const image = { src: "data:image/png;base64,AAAA", width: 40, height: 30 };
  const decoded = { decoded: true } as unknown as CanvasImageSource;
  const images = { get: (of: { src: string }) => (of.src === image.src ? decoded : undefined) };
  const picture = (id: string, rest: Partial<Shape> = {}): Shape =>
    ({ type: "path", id, z: id, d: "M0 0H40V30H0Z", style: {}, image, ...rest }) as Shape;

  it("draws the decoded image as large as its box, from the top-left of the shape", () => {
    const { ctx, calls } = textRecorder();
    drawShapes(ctx, sceneOf(picture("i", { transform: [2, 0, 0, 2, 5, 6] })), { images });
    expect(calls).toEqual([
      ["save"],
      ["transform", 2, 0, 0, 2, 5, 6],
      ["globalAlpha=", 1],
      ["drawImage", decoded, 0, 0, 40, 30],
      ["restore"],
    ]);
  });

  it("is as transparent as the globalAlpha of its style, and has no fill or outline", () => {
    const { ctx, calls } = textRecorder();
    const styled = picture("i", {
      style: { globalAlpha: 0.25, fillStyle: "#f00", strokeStyle: "#00f", lineWidth: 5 },
    });
    drawShapes(ctx, sceneOf(styled), { images });
    expect(calls).toContainEqual(["globalAlpha=", 0.25]);
    const names = calls.map(([name]) => name);
    expect(names).toContain("drawImage");
    expect(names).not.toContain("fill");
    expect(names).not.toContain("stroke");
  });

  it("draws nothing while the image is not decoded, and not while hidden", () => {
    const waiting = { ...image, src: "data:image/png;base64,BBBB" };
    const { ctx, calls } = textRecorder();
    drawShapes(ctx, sceneOf(picture("w", { image: waiting } as Partial<Shape>)), { images });
    drawShapes(ctx, sceneOf(picture("h", { hidden: true })), { images });
    drawShapes(ctx, sceneOf(picture("n")));
    expect(calls).toEqual([]);
  });

  it("goes in the order of z with the other shapes", () => {
    const { ctx, calls } = textRecorder();
    drawShapes(ctx, sceneOf(box("c", 0, 0), picture("b"), box("a", 0, 0)), { images });
    expect(calls.filter(([name]) => name === "fill" || name === "drawImage")).toEqual([
      ["fill", expect.anything(), "nonzero"],
      ["drawImage", decoded, 0, 0, 40, 30],
      ["fill", expect.anything(), "nonzero"],
    ]);
  });

  it("leaves out an image whose box is outside the view", () => {
    const { ctx, calls } = textRecorder();
    const view = { x: 0, y: 0, width: 100, height: 100 };
    drawShapes(ctx, sceneOf(picture("far", { transform: [1, 0, 0, 1, 500, 500] })), {
      images,
      view,
    });
    drawShapes(ctx, sceneOf(picture("near", { transform: [1, 0, 0, 1, 90, 0] })), {
      images,
      view,
    });
    expect(calls.filter(([name]) => name === "drawImage")).toHaveLength(1);
  });
});

describe("drawShapes with effects", () => {
  const shadow = { shadowColor: "#123", shadowBlur: 10, shadowOffsetX: 3, shadowOffsetY: -4 };

  it("gives the canvas the shadow in pixels: the canvas does not zoom a shadow", () => {
    const at: unknown[] = [];
    const ctx = {
      save() {},
      restore() {},
      transform() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }),
      fill() {
        at.push([this.shadowColor, this.shadowBlur, this.shadowOffsetX, this.shadowOffsetY]);
      },
      shadowColor: "",
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
    };
    const shape = box("a", 0, 0, { style: { fillStyle: "a", ...shadow } });
    drawShapes(ctx as unknown as CanvasRenderingContext2D, sceneOf(shape));
    expect(at).toEqual([["#123", 20, 6, -8]]);
  });

  it("draws a shape outside the view whose shadow reaches into it", () => {
    const view = { x: 0, y: 0, width: 100, height: 100 };
    const { ctx, drawn } = recorder();
    Object.assign(ctx, { getTransform: () => ({ a: 1, d: 1 }) });
    const style = { fillStyle: "s", shadowColor: "#000", shadowOffsetX: -50 };
    drawShapes(ctx, sceneOf(box("s", 120, 0, { style }), box("t", 120, 0)), { view });
    expect(drawn).toEqual(["s"]);
  });
});
