import type { DrawingData, PathStyle, ShapeImage, ShapeMotion } from "path2draw";
import { animate, toAnimatedSVG } from "path2draw/animate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawScene, GOLDEN_RATIO_LIMIT, SIZE } from "../../testing/color-and-width-fixtures.ts";
import { paintedCanvas } from "../../testing/pictures.ts";
import { compare, readRaster, svgRaster } from "../../testing/pixels.ts";
import { eventually } from "../../testing/wait.ts";

const src = paintedCanvas(60, 40, (ctx) => {
  ctx.fillStyle = "#2f9e44";
  ctx.fillRect(0, 0, 60, 40);
  ctx.fillStyle = "#1971c2";
  ctx.fillRect(0, 0, 30, 20);
}).toDataURL("image/png");

const SHADOW = {
  shadowColor: "rgba(20, 20, 60, 0.7)",
  shadowBlur: 6,
  shadowOffsetX: 6,
  shadowOffsetY: 9,
} satisfies PathStyle;
const TURNED = [0.9, 0.4, -0.4, 0.9, 45, 25];
const BOX = "M0 0H44V30H0Z";

interface Moving {
  d?: string;
  style?: PathStyle;
  transform?: number[];
  image?: ShapeImage;
  motion: ShapeMotion;
}

const sceneOf = (shape: Moving): DrawingData =>
  ({
    schema: 2,
    width: SIZE,
    height: SIZE,
    background: "#fff",
    shapes: {
      below: {
        type: "path",
        id: "below",
        z: "D",
        d: "M0 70H120V84H0Z",
        style: { fillStyle: "#ffd43b" },
      },
      a: {
        type: "path",
        id: "a",
        z: "G",
        d: BOX,
        style: { fillStyle: "#e4572e", strokeStyle: "#333", lineWidth: 5 },
        transform: TURNED,
        ...shape,
      },
    },
  }) as unknown as DrawingData;

const times = { duration: 2, delay: 0.5 } as const;
const scenes: Record<string, Moving> = {
  "a move": { motion: { type: "move", x: 30, y: -20, ...times } },
  "a move with a shadow, there and back": {
    style: { fillStyle: "#e4572e", ...SHADOW },
    motion: { type: "move", x: -30, y: 25, ...times, repeat: "alternate" },
  },
  "a turn whose shadow stays below": {
    style: { fillStyle: "#e4572e", ...SHADOW },
    motion: { type: "rotate", turns: -0.75, ...times },
  },
  "a turn again and again": {
    motion: { type: "rotate", turns: 1, ...times, repeat: "loop" },
  },
  "a blurred shape that grows": {
    style: { fillStyle: "#1e78dc", blur: 3 },
    motion: { type: "scale", scale: 1.6, ...times },
  },
  "a see-through fill and line that fade in as one": {
    style: { fillStyle: "#e4572e", strokeStyle: "#333", lineWidth: 8, globalAlpha: 0.7, ...SHADOW },
    motion: { type: "fade", to: "in", ...times },
  },
  "a shape past the edge that fades out": {
    transform: [1, 0, 0, 1, -20, 100],
    motion: { type: "fade", to: "out", ...times },
  },
  "a blink": { motion: { type: "blink", ...times, repeat: "loop" } },
  "a picture that turns": {
    d: "M0 0H60V40H0Z",
    image: { src, width: 60, height: 40, sepia: 0.5 },
    style: { ...SHADOW },
    transform: [1, 0, 0, 1, 30, 35],
    motion: { type: "rotate", turns: 0.5, ...times },
  },
};

const START = 5000;
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"],
    now: START,
  });
});
afterEach(() => {
  vi.useRealTimers();
});

const rasterOf = (canvas: HTMLCanvasElement) =>
  readRaster(canvas.getContext("2d") as CanvasRenderingContext2D, SIZE, SIZE);

const svgPausedAt = (svg: string, seconds: number) =>
  svg.replace(
    /(style="animation:\S+ \S+ ease-in-out )(\S+)s([^"]*)"/g,
    (_, start: string, delay: string, rest: string) =>
      `${start}${Number(delay) - seconds}s${rest} paused"`,
  );

async function expectSame(
  name: string,
  a: ReturnType<typeof rasterOf>,
  b: typeof a,
  assert: typeof expect | typeof expect.soft = expect.soft,
) {
  const { ratio, message } = await compare(`animate.${name}`, a, b);
  assert(ratio, message).toBeLessThan(GOLDEN_RATIO_LIMIT);
}

describe("at a time of the motion, the canvas looks as the <img> of toAnimatedSVG does", () => {
  for (const [name, shape] of Object.entries(scenes)) {
    it(name, async () => {
      const { canvas, drawing } = drawScene(sceneOf(shape));
      await eventually(async () => {
        vi.advanceTimersToNextFrame();
        await expectSame(
          `rest.${name}`,
          rasterOf(canvas),
          await svgRaster(drawing.toSVG(), SIZE, SIZE),
          expect,
        );
      });
      const rest = rasterOf(canvas);
      const { shapes } = drawing;
      const svg = toAnimatedSVG(drawing);
      const player = animate(drawing);
      const looks = new Set<string>();

      for (const seconds of [0.25, 1.1, 1.5, 2.2]) {
        player.play({ loop: false });
        vi.advanceTimersByTime(seconds * 1000);
        // The last frame was up to 16 ms ago: draw the one of this time
        drawing.redraw();
        const shown = rasterOf(canvas);
        looks.add(shown.data.join());
        await expectSame(
          `${seconds}.${name}`,
          shown,
          await svgRaster(svgPausedAt(svg, seconds), SIZE, SIZE),
        );
      }
      expect(looks.size).toBeGreaterThanOrEqual(3);

      player.stop();
      // Not pixel for pixel: after another canvas was drawn on a canvas, Chromium smooths its edges differently
      await expectSame(`stopped.${name}`, rasterOf(canvas), rest);
      expect(drawing.shapes).toBe(shapes);
      expect(drawing.canUndo).toBe(false);
    });
  }
});

describe("the end of a drawing that plays", () => {
  it("puts the shapes back at rest, or starts again with loop", () => {
    const { canvas, drawing } = drawScene(sceneOf(scenes["a move"] as Moving));
    vi.advanceTimersToNextFrame();
    const rest = rasterOf(canvas).data;
    const player = animate(drawing);
    expect(player.duration).toBe(2.5);

    player.play();
    vi.advanceTimersByTime(2450);
    expect(player.playing).toBe(true);
    expect(rasterOf(canvas).data).not.toEqual(rest);
    vi.advanceTimersByTime(100);
    expect(player.playing).toBe(false);
    expect(rasterOf(canvas).data).toEqual(rest);

    player.play({ loop: true });
    vi.advanceTimersByTime(2700);
    expect(player.playing).toBe(true);
    expect(rasterOf(canvas).data).toEqual(rest);
    vi.advanceTimersByTime(1000);
    expect(rasterOf(canvas).data).not.toEqual(rest);
    player.stop();
    expect(rasterOf(canvas).data).toEqual(rest);
  });
});
