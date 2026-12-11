import { describe, expect, inject, it } from "vitest";
import {
  BAD_RATIO_LIMIT,
  compare,
  loadRaster,
  newCanvas,
  readRaster,
  writePng,
} from "../../testing/pixels.ts";
import { fixtures } from "../../testing/render/fixtures.ts";
import { drawScene, shapePath } from "./draw.ts";

type Scene = Parameters<typeof drawScene>[1];
type Shape = Parameters<typeof shapePath>[0];

const goldenUrls = import.meta.glob<string>("../../testing/fixtures/golden/*.png", {
  query: "?url",
  import: "default",
  eager: true,
});

describe("drawScene matches the golden (testing/fixtures/golden; UPDATE_GOLDEN=1 writes the ones that do not match)", () => {
  for (const [name, scene] of Object.entries(fixtures)) {
    it(name, async () => {
      const file = `testing/fixtures/golden/${name}.png`;
      const url = goldenUrls[`../../${file}`];
      const { canvas, ctx } = newCanvas(scene.width, scene.height);
      drawScene(ctx, scene);
      const drawn = readRaster(ctx, scene.width, scene.height);
      const diff =
        url === undefined
          ? undefined
          : await compare(`canvas.golden.${name}`, await loadRaster(url), drawn);
      // A browser may encode the same picture into other bytes, so only a picture that does not match is written
      if (diff === undefined || (inject("updateGolden") && diff.ratio >= BAD_RATIO_LIMIT)) {
        await writePng(file, canvas);
        return;
      }
      expect(diff.ratio, diff.message).toBeLessThan(BAD_RATIO_LIMIT);
    });
  }
});

describe("without Path2D (globalThis.Path2D removed, as in a canvas library for Node), drawScene draws each shape into the ctx", () => {
  function drawWithoutPath2D(scene: Scene) {
    const { ctx } = newCanvas(scene.width, scene.height);
    const real = globalThis.Path2D;
    (globalThis as { Path2D?: typeof Path2D }).Path2D = undefined;
    try {
      expect(globalThis.Path2D).toBeUndefined();
      drawScene(ctx, scene);
    } finally {
      globalThis.Path2D = real;
    }
    return ctx;
  }

  for (const [name, scene] of Object.entries(fixtures)) {
    it(`matches the golden: ${name}`, async () => {
      const url = goldenUrls[`../../testing/fixtures/golden/${name}.png`];
      expect(url, `golden not found: ${name}`).toBeTypeOf("string");
      const ctx = drawWithoutPath2D(scene);
      const { ratio, message } = await compare(
        `canvas.no-path2d.golden.${name}`,
        await loadRaster(url as string),
        readRaster(ctx, scene.width, scene.height),
      );
      expect(ratio, message).toBeLessThan(BAD_RATIO_LIMIT);
    });
  }

  it("the ctx state (transform, alpha) is restored after drawing", () => {
    const ctx = drawWithoutPath2D(fixtures.transform);
    expect(ctx.globalAlpha).toBe(1);
    const t = ctx.getTransform();
    expect([t.a, t.b, t.c, t.d, t.e, t.f]).toEqual([1, 0, 0, 1, 0, 0]);
  });
});

describe("cache", () => {
  const scene = Object.values(fixtures)[0];
  it("the second draw of the same shape does not rebuild the Path2D", () => {
    if (!scene) throw new Error("fixture not found");
    const cache = new WeakMap<Shape, Path2D>();
    const { ctx } = newCanvas(scene.width, scene.height);
    const real = globalThis.Path2D;
    let made = 0;
    globalThis.Path2D = class extends real {
      constructor(d?: string | Path2D) {
        super(d);
        made++;
      }
    };
    try {
      drawScene(ctx, scene, { cache });
      const first = made;
      expect(first).toBeGreaterThan(0);
      drawScene(ctx, scene, { cache });
      expect(made).toBe(first);
    } finally {
      globalThis.Path2D = real;
    }
  });
});

describe("shapePath", () => {
  it("a freehand stroke becomes a standard Path2D (hit by isPointInStroke)", () => {
    const path = shapePath({
      id: "s",
      z: "a",
      type: "stroke",
      points: [10, 10, 50, 10, 90, 10],
    } as unknown as Shape);
    expect(path).toBeInstanceOf(Path2D);
    const { ctx } = newCanvas(100, 100);
    ctx.lineWidth = 4;
    expect(ctx.isPointInStroke(path, 50, 10)).toBe(true);
    expect(ctx.isPointInStroke(path, 50, 40)).toBe(false);
  });
});
