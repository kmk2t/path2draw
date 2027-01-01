import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Scene, Shape } from "../core/types.ts";
import { StillLayers } from "./still-layers.ts";

type Matrix = [number, number, number, number, number, number];

/** Records the shapes painted (by their color) and the pictures laid on it */
class FakeContext {
  drawn: string[] = [];
  pictures = 0;
  fillStyle = "";
  strokeStyle = "";
  #matrix: Matrix = [1, 0, 0, 1, 0, 0];
  readonly canvas: { width: number; height: number };
  constructor(canvas: { width: number; height: number }) {
    this.canvas = canvas;
  }
  setTransform(...matrix: Matrix) {
    this.#matrix = matrix;
  }
  getTransform() {
    const [a, b, c, d, e, f] = this.#matrix;
    return { a, b, c, d, e, f };
  }
  resetTransform() {
    this.#matrix = [1, 0, 0, 1, 0, 0];
  }
  fill() {
    this.drawn.push(this.fillStyle);
  }
  drawImage() {
    this.pictures++;
  }
  save() {}
  restore() {}
  transform() {}
  beginPath() {}
  rect() {}
  clip() {}
  clearRect() {}
  moveTo() {}
  lineTo() {}
  closePath() {}
}

let made: FakeContext[] = [];
beforeEach(() => {
  made = [];
  vi.stubGlobal(
    "OffscreenCanvas",
    class extends EventTarget {
      width: number;
      height: number;
      readonly #ctx: FakeContext;
      constructor(width: number, height: number) {
        super();
        this.width = width;
        this.height = height;
        this.#ctx = new FakeContext(this);
        made.push(this.#ctx);
      }
      getContext() {
        return this.#ctx;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const COUNT = 1000;
const SIZE = 1000;
const name = (i: number) => `s${String(i).padStart(4, "0")}`;

/** Squares of 10 units in rows of 40, 25 apart */
const square = (i: number, over: Partial<Shape> = {}): Shape =>
  ({
    type: "path",
    id: name(i),
    z: name(i),
    d: `M${(i % 40) * 25} ${Math.floor(i / 40) * 25}h10v10h-10Z`,
    style: { fillStyle: name(i) },
    ...over,
  }) as Shape;
const sceneOf = (shapes: Shape[]): Pick<Scene, "shapes"> => ({
  shapes: Object.fromEntries(shapes.map((shape) => [shape.id, shape])),
});
const many = () => Array.from({ length: COUNT }, (_, i) => square(i));

function board() {
  const layers = new StillLayers();
  const screen = new FakeContext({ width: SIZE, height: SIZE });
  const draw = (
    shapes: Shape[],
    { scale = 1, x = 0, y = 0, live = [] as string[], sharp = false } = {},
  ) => {
    for (const ctx of [screen, ...made]) {
      ctx.drawn = [];
      ctx.pictures = 0;
    }
    screen.setTransform(scale, 0, 0, scale, x, y);
    const view = { x: -x / scale, y: -y / scale, width: SIZE / scale, height: SIZE / scale };
    const scaled = layers.draw(
      screen as unknown as CanvasRenderingContext2D,
      sceneOf(shapes),
      { view },
      (shape) => live.includes(shape.id),
      sharp,
    );
    return { scaled, screen: screen.drawn, kept: made.flatMap((ctx) => ctx.drawn) };
  };
  return { layers, draw };
}

describe("StillLayers", () => {
  it("keeps no picture of a drawing with few shapes", () => {
    const { draw } = board();
    expect(draw([square(0), square(1)]).screen).toEqual([name(0), name(1)]);
    expect(made).toHaveLength(0);
  });

  it("paints every shape once, and none when nothing changed", () => {
    const { draw } = board();
    const shapes = many();
    expect(draw(shapes).kept).toHaveLength(COUNT);
    expect(draw(shapes)).toEqual({ scaled: false, screen: [], kept: [] });
  });

  it("paints only the shape that is being drawn, and adds it to the picture when it is done", () => {
    const { draw } = board();
    const shapes = many();
    draw(shapes);
    const line = square(COUNT);
    expect(draw([...shapes, line], { live: [line.id] })).toMatchObject({
      screen: [line.id],
      kept: [],
    });
    expect(draw([...shapes, line])).toMatchObject({ screen: [], kept: [line.id] });
  });

  it("paints only a shape that moves between others, from its second move on and when it is let go", () => {
    const { draw } = board();
    const shapes = many();
    draw(shapes);
    const id = name(500);
    const moved = (e: number) => shapes.with(500, square(500, { transform: [1, 0, 0, 1, e, 0] }));
    draw(moved(1), { live: [id] });
    expect(draw(moved(2), { live: [id] })).toMatchObject({ screen: [id], kept: [] });
    expect(draw(moved(2))).toMatchObject({ screen: [], kept: [id] });
  });

  it("lets the caller paint the shapes that move, and every shape when many are between them", () => {
    const layers = new StillLayers();
    const screen = new FakeContext({ width: SIZE, height: SIZE });
    const shapes = many();
    const painted = (live: string[]) => {
      const calls: string[][] = [];
      layers.draw(
        screen as unknown as CanvasRenderingContext2D,
        sceneOf(shapes),
        { view: { x: 0, y: 0, width: SIZE, height: SIZE } },
        (shape) => live.includes(shape.id),
        false,
        (_ctx, some) => calls.push(some.map(({ id }) => id)),
      );
      return calls;
    };
    expect(painted([name(3), name(5)])).toEqual([[name(3), name(4), name(5)]]);
    expect(painted([])).toEqual([]);
    expect(painted([name(0), name(COUNT - 1)])).toEqual([shapes.map(({ id }) => id)]);
  });

  it("paints only the shapes around one that changed or is gone", () => {
    const { draw } = board();
    const shapes = many();
    draw(shapes);
    const recolored = shapes.with(41, square(41, { style: { fillStyle: "new" } }));
    expect(draw(recolored)).toMatchObject({ screen: [], kept: ["new"] });
    expect(draw(recolored.toSpliced(41, 1))).toMatchObject({ screen: [], kept: [] });
  });

  it("paints only what comes into view when the view moves", () => {
    const { draw } = board();
    const shapes = many();
    draw(shapes);
    const { screen, kept } = draw(shapes, { x: 0, y: -25 });
    expect(screen).toEqual([]);
    expect(kept.length).toBeLessThanOrEqual(80);
  });

  it("scales the picture while the zoom changes, and paints it again when it is to be sharp", () => {
    const { draw } = board();
    const shapes = many();
    draw(shapes);
    expect(draw(shapes, { scale: 1.2 })).toEqual({ scaled: true, screen: [], kept: [] });
    const sharp = draw(shapes, { scale: 1.2, sharp: true });
    expect(sharp.scaled).toBe(false);
    expect(sharp.kept.length).toBeGreaterThan(500);
  });

  it("paints at once when the zoom is far from that of the picture, or a shape changed with it", () => {
    const { draw } = board();
    const shapes = many();
    draw(shapes);
    expect(draw(shapes, { scale: 3 }).scaled).toBe(false);
    expect(draw(shapes.slice(1), { scale: 3.1 }).scaled).toBe(false);
  });

  it("paints every shape again after clear", () => {
    const { layers, draw } = board();
    const shapes = many();
    draw(shapes);
    layers.clear();
    expect(draw(shapes).kept).toHaveLength(COUNT);
  });
});
