import type {
  DrawingData,
  PathStyle,
  ShapeFilter,
  ShapeImage,
  ShapeMotion,
  ShapeText,
} from "path2draw";
import { animate, toAnimatedSVG } from "path2draw/animate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";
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
  text?: ShapeText;
  motion?: ShapeMotion;
  filter?: ShapeFilter[];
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
  "a pen line that is drawn": {
    d: "M15 90C20 10 60 10 60 60S100 100 105 30M20 20L100 25M60 105H60.01",
    style: { strokeStyle: "#333", lineWidth: 6, lineCap: "round", lineJoin: "round" },
    transform: [1, 0, 0, 1, 0, 0],
    motion: { type: "draw", ...times },
  },
  "a dashed line that crosses itself, drawn there and back": {
    d: "M10 20L110 100L110 20L10 100",
    style: { strokeStyle: "#1971c2", lineWidth: 5, lineDash: [12, 7], globalAlpha: 0.6 },
    transform: [1, 0, 0, 1, 0, 0],
    motion: { type: "draw", ...times, repeat: "alternate" },
  },
  "a turned box with a hole, a line and a shadow that is drawn": {
    d: "M0 0H44V30H0ZM12 8V22H32V8Z",
    style: { fillStyle: "#e4572e", strokeStyle: "#333", lineWidth: 5, ...SHADOW },
    motion: { type: "draw", ...times },
  },
  "a circle and a blur that are drawn again and again": {
    d: "M60 0A30 30 0 1 1 0 0A30 30 0 1 1 60 0Z",
    style: { fillStyle: "#ffd43b", strokeStyle: "#1971c2", lineWidth: 6, blur: 2 },
    transform: [1, 0, 0, 1, 30, 55],
    motion: { type: "draw", ...times, repeat: "loop" },
  },
  "a text of two lines that is written": {
    d: "M0 0H76V58H0Z",
    text: { value: "Hello\ngj", size: 24, family: "sans-serif" },
    style: { fillStyle: "#1864ab", ...SHADOW },
    transform: [0.95, 0.2, -0.2, 0.95, 25, 20],
    motion: { type: "draw", ...times },
  },
  "a picture that is drawn": {
    d: "M0 0H60V40H0Z",
    image: { src, width: 60, height: 40, sepia: 0.5 },
    style: { ...SHADOW },
    motion: { type: "draw", ...times },
  },
  "a box with a line that is taken away": {
    d: "M20 30H90V60H20Z",
    style: { fillStyle: "#e4572e", strokeStyle: "#333", lineWidth: 5 },
    motion: { type: "draw", to: "out", ...times },
  },
  "a line with a fill that is drawn and taken away, with an easing": {
    d: "M20 30H90V60H20Z",
    style: { fillStyle: "#e4572e", strokeStyle: "#333", lineWidth: 5 },
    motion: { type: "draw", to: "in-out", duration: 0.9, stay: 0.2, delay: 0.5, easing: "ease-in" },
  },
  "a box that fades in and out": {
    motion: { type: "fade", to: "in-out", duration: 0.9, stay: 0.2, delay: 0.5, easing: "linear" },
  },
  "a move that ends slowly, there and back": {
    motion: { type: "move", x: 30, y: -20, ...times, easing: "ease-out", repeat: "alternate" },
  },
  "a star that turns into a heart": {
    d: "M50 2L61 35L96 35L68 56L78 90L50 69L22 90L32 56L4 35L39 35Z",
    style: { fillStyle: "#f08c00", strokeStyle: "#333", lineWidth: 4, lineJoin: "round" },
    transform: [1, 0, 0, 1, 10, 15],
    motion: {
      type: "morph",
      d: "M50 90C10 60 0 40 8 22C18 2 42 6 50 26C58 6 82 2 92 22C100 40 90 60 50 90Z",
      ...times,
    },
  },
  "a turned ring with a shadow that turns into a box, there and back": {
    d: "M60 30A30 30 0 0 1 0 30A30 30 0 0 1 60 30ZM45 30A15 15 0 0 0 15 30A15 15 0 0 0 45 30Z",
    style: { fillStyle: "#e4572e", ...SHADOW },
    motion: { type: "morph", d: BOX, ...times, repeat: "alternate", easing: "linear" },
  },
  "a wave that turns into a circle": {
    d: "M15 60C30 10 45 10 60 60S90 110 105 60",
    style: { strokeStyle: "#1971c2", lineWidth: 6, lineCap: "round", lineJoin: "round" },
    transform: [1, 0, 0, 1, 0, 0],
    motion: { type: "morph", d: "M100 60A40 40 0 0 1 20 60A40 40 0 0 1 100 60Z", ...times },
  },
  "a heart that comes from a star": {
    d: "M50 90C10 60 0 40 8 22C18 2 42 6 50 26C58 6 82 2 92 22C100 40 90 60 50 90Z",
    style: { fillStyle: "#f08c00" },
    transform: [1, 0, 0, 1, 10, 15],
    motion: {
      type: "morph",
      to: "in",
      d: "M50 2L61 35L96 35L68 56L78 90L50 69L22 90L32 56L4 35L39 35Z",
      ...times,
    },
  },
  "a picture that turns": {
    d: "M0 0H60V40H0Z",
    image: { src, width: 60, height: 40, sepia: 0.5 },
    style: { ...SHADOW },
    transform: [1, 0, 0, 1, 30, 35],
    motion: { type: "rotate", turns: 0.5, ...times },
  },
};

const mosaic = { type: "mosaic", amount: 16, to: "in", duration: 2.3, easing: "linear" } as const;
const glitch = { type: "glitch", amount: 12, duration: 2, repeat: "loop" } as const;
const filterScenes: Record<string, Moving> = {
  "a glitch again and again": { filter: [glitch] },
  "a glitch of a text with a shadow that turns, and gets calm": {
    d: "M0 0H76V29H0Z",
    text: { value: "Hello", size: 24, family: "sans-serif" },
    style: { fillStyle: "#1864ab", ...SHADOW },
    motion: { type: "rotate", turns: 0.5, ...times },
    filter: [{ type: "glitch", amount: 24, to: "in", duration: 2.5 }],
  },
  "a mosaic that gets finer": { filter: [mosaic] },
  "a mosaic that gets coarse and stays, after a delay": {
    filter: [{ ...mosaic, to: "out", delay: 0.5, duration: 0.9 }],
    motion: { type: "scale", scale: 1.5, ...times },
  },
  "a mosaic that comes and goes, after a delay": {
    filter: [{ ...mosaic, duration: 0.7, delay: 0.45, repeat: "alternate" }],
  },
  "a mosaic of a picture that fades in": {
    d: "M0 0H60V40H0Z",
    image: { src, width: 60, height: 40, sepia: 0.5 },
    style: {},
    motion: { type: "fade", to: "in", ...times },
    filter: [{ ...mosaic, amount: 9 }],
  },
  "a star that turns into a box, in a mosaic with a glitch": {
    d: "M50 2L61 35L96 35L68 56L78 90L50 69L22 90L32 56L4 35L39 35Z",
    style: { fillStyle: "#f08c00" },
    transform: [1, 0, 0, 1, 10, 15],
    motion: { type: "morph", d: BOX, ...times },
    filter: [mosaic, glitch],
  },
  "a shape past the edge with a glitch and a mosaic": {
    transform: [1, 0, 0, 1, -20, 100],
    filter: [glitch, mosaic],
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

/**
 * An `<img>` cannot be paused: here its time goes so slowly that it stands still. `seconds` is before
 * the end, because an animation that has ended before the SVG begins never shows.
 */
function svgPausedAt(svg: string, seconds: number): string {
  const SLOWER = 10_000;
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  for (const set of root.querySelectorAll("set")) {
    const begin = set.hasAttribute("begin")
      ? Number.parseFloat(set.getAttribute("begin") ?? "")
      : -100;
    set.setAttribute("begin", `${(begin - seconds) * SLOWER}s`);
  }
  for (const animation of root.querySelectorAll("animate, animateTransform")) {
    const time = (name: string) => Number.parseFloat(animation.getAttribute(name) ?? "0");
    animation.setAttribute("begin", `${(time("begin") - seconds) * SLOWER}s`);
    animation.setAttribute("dur", `${time("dur") * SLOWER}s`);
  }
  return new XMLSerializer().serializeToString(root);
}

async function expectSame(
  name: string,
  a: ReturnType<typeof rasterOf>,
  b: typeof a,
  assert: typeof expect | typeof expect.soft = expect.soft,
) {
  const { ratio, message } = await compare(`animate.${name}`, a, b);
  assert(ratio, message).toBeLessThan(GOLDEN_RATIO_LIMIT);
}

type GroupMotions = Record<string, ShapeMotion>;
type GroupFilters = Record<string, ShapeFilter[]>;

const ofGroups = (
  all: GroupMotions | GroupFilters,
  name: string,
  groups: readonly string[] = [],
) => {
  const own = Object.entries(all).filter(([id]) => groups.includes(id));
  return own.length ? { [name]: Object.fromEntries(own) } : {};
};

function part(id: string, d: string, fillStyle: string, groups: string, rest: object = {}) {
  const { style, ...others } = rest as { style?: PathStyle };
  return { id, d, style: { fillStyle, ...style }, groups: groups.split("/"), ...others };
}

function groupScene(
  parts: readonly { id: string; groups?: readonly string[] }[],
  motions: GroupMotions,
  sheet: object = { width: SIZE, height: SIZE },
  filters: GroupFilters = {},
): DrawingData {
  const shapes = parts.map((shape, i) => {
    const own = {
      ...ofGroups(motions, "groupMotions", shape.groups),
      ...ofGroups(filters, "groupFilters", shape.groups),
    };
    return [shape.id, { type: "path", z: `${i + 1}V`, ...shape, ...own }];
  });
  return {
    schema: 2,
    ...sheet,
    background: "#fff",
    shapes: Object.fromEntries(shapes),
  } as unknown as DrawingData;
}

const LEFT = "M20 40H60V75H20Z";
const RIGHT = "M45 55H95V85H45Z";
const [RED, BLUE, GREEN] = ["#e4572e", "#1971c2", "#2f9e44"] as const;
const PEN = { fillStyle: undefined, strokeStyle: RED, lineWidth: 7 };
const turn = { type: "rotate", turns: 0.4, ...times } as const;
const grow = { type: "scale", scale: 1.5, ...times } as const;
const slide = { type: "move", x: 18, y: -22, ...times } as const;
const fadeOut = { type: "fade", to: "out", ...times } as const;

const groupScenes: Record<string, DrawingData> = {
  "a group with one shadow that turns": groupScene(
    [part("a", LEFT, RED, "g", { style: SHADOW }), part("b", RIGHT, BLUE, "g")],
    { g: turn },
  ),
  "a shape that turns into another one with other colors and another line": groupScene(
    [
      part("a", LEFT, RED, "g", {
        style: { fillStyle: "#ffd43b80", strokeStyle: "#333", lineWidth: 2 },
      }),
      part("b", "M0 0H30V20H0Z", BLUE, "g", {
        transform: [1.5, 0.5, -0.5, 1.5, 50, 40],
        style: {
          fillStyle: "rebeccapurple",
          strokeStyle: "#e03131",
          lineWidth: 5,
          globalAlpha: 0.7,
        },
      }),
    ],
    { g: { type: "morph", ...times, repeat: "alternate" } },
  ),
  "a fill that comes from a line, in a group that turns": groupScene(
    [
      // WebKit cuts a sharp miter of a canvas off, of a shape without a motion too
      part("a", LEFT, GREEN, "o/g", { style: { lineJoin: "round", ...SHADOW } }),
      part("b", "M45 55L105 70L45 85Z", RED, "o/g", {
        style: { fillStyle: undefined, strokeStyle: "#e03131", lineWidth: 8 },
      }),
    ],
    { o: turn, g: { type: "morph", to: "in", ...times } },
  ),
  "a group that turns": groupScene([part("a", LEFT, RED, "g"), part("b", RIGHT, BLUE, "g")], {
    g: { ...turn, repeat: "alternate" },
  }),
  "a group with a blurred shape that grows": groupScene(
    [part("a", LEFT, RED, "g", { style: { blur: 3 } }), part("b", RIGHT, BLUE, "g")],
    { g: grow },
  ),
  "a group with a shadow that fades out": groupScene(
    [part("a", LEFT, RED, "g", { style: SHADOW }), part("b", RIGHT, BLUE, "g")],
    { g: fadeOut },
  ),
  "a group in a group, with a shape that moves by itself": groupScene(
    [
      part("a", LEFT, RED, "out/in", { transform: [0.9, 0.3, -0.3, 0.9, 10, 0] }),
      part("b", RIGHT, BLUE, "out/in", { motion: slide }),
      part("c", "M70 15H100V35H70Z", GREEN, "out"),
    ],
    { out: turn, in: { ...grow, scale: 0.4 } },
  ),
  "a group in a group, with a shadow only in the outer one": groupScene(
    [
      part("a", LEFT, RED, "out/in"),
      part("b", RIGHT, BLUE, "out/in", { motion: { type: "blink", ...times } }),
      part("c", "M70 15H100V35H70Z", GREEN, "out", { style: SHADOW, motion: grow }),
    ],
    { out: turn, in: slide },
  ),
  "a group that fades in one that fades, while both turn inside": groupScene(
    [
      part("a", LEFT, RED, "out/in/most"),
      part("b", RIGHT, BLUE, "out/in/most"),
      part("c", "M50 30H100V65H50Z", GREEN, "out"),
    ],
    { out: fadeOut, in: { type: "blink", ...times }, most: turn },
  ),
  "a group with another shape between, that fades out": groupScene(
    [
      part("a", LEFT, RED, "g"),
      { ...part("between", "M50 30H75V95H50Z", GREEN, "x"), groups: ["x"] },
      part("b", RIGHT, BLUE, "g"),
      part("c", "M60 70H110V100H60Z", RED, "g"),
    ],
    { g: fadeOut },
  ),
  "a group with another shape between, that turns": groupScene(
    [
      part("a", LEFT, RED, "g"),
      part("between", "M50 30H75V95H50Z", GREEN, "x"),
      part("b", RIGHT, BLUE, "g", { style: SHADOW }),
    ],
    { g: turn },
  ),
  "a group drawn stroke by stroke, with a shape in it that turns": groupScene(
    [
      part("a", "M20 30H100", RED, "g", { style: PEN }),
      part("b", "M60 15V105", RED, "g", { style: { ...PEN, ...SHADOW } }),
      part("c", RIGHT, BLUE, "g/h", { motion: turn }),
      part("d", LEFT, GREEN, "g/h", { motion: { type: "draw", ...times } }),
    ],
    { g: { type: "draw", ...times }, h: slide },
  ),
  "a group with a line, a fill and a text that are drawn together": groupScene(
    [
      part("a", "M20 30H100", RED, "g", { style: PEN }),
      part("b", RIGHT, BLUE, "g"),
      part("c", "M0 0H40V24H0Z", GREEN, "g", {
        text: { value: "abc", size: 20, family: "sans-serif" },
        transform: [1, 0, 0, 1, 10, 85],
      }),
    ],
    { g: { type: "draw", order: "together", ...times } },
  ),
  "a group whose shapes are taken away one after the other": groupScene(
    [
      part("a", "M20 30H100", RED, "g", { style: PEN }),
      part("b", RIGHT, BLUE, "g"),
      part("c", "M0 0H40V24H0Z", GREEN, "g", {
        text: { value: "abc", size: 20, family: "sans-serif" },
        transform: [1, 0, 0, 1, 10, 85],
      }),
    ],
    { g: { type: "draw", to: "out", ...times } },
  ),
  "a group that turns, with a shape in it that turns into another": groupScene(
    [
      part("a", LEFT, RED, "g", {
        motion: { type: "morph", d: "M40 20L70 75H10Z", ...times, repeat: "loop" },
      }),
      part("b", RIGHT, BLUE, "g"),
    ],
    { g: turn },
  ),
  "a group that turns, with a mosaic in it": groupScene(
    [part("a", LEFT, RED, "g", { filter: [mosaic] }), part("b", RIGHT, BLUE, "g")],
    { g: turn },
  ),
  "a group that fades out, with a glitch in it": groupScene(
    [
      part("a", LEFT, RED, "g", { filter: [{ ...glitch, amount: 24 }] }),
      part("b", RIGHT, BLUE, "g"),
    ],
    { g: fadeOut },
  ),
  "a group that turns and fades out, in a mosaic": groupScene(
    [part("a", LEFT, RED, "out/g"), part("b", RIGHT, BLUE, "out/g", { motion: slide })],
    { out: fadeOut, g: turn },
    undefined,
    { g: [mosaic] },
  ),
  "a group with a mosaic in one with a glitch that moves, with a shape between": groupScene(
    [
      // Without a shadow: Chromium cuts one off in an SVG with a filter in a filter
      part("a", LEFT, RED, "out/g"),
      part("between", "M50 30H75V95H50Z", GREEN, "x"),
      part("b", RIGHT, BLUE, "out/g", { filter: [glitch] }),
    ],
    { out: slide, g: grow },
    undefined,
    { g: [mosaic], out: [glitch] },
  ),
  "a group with one shape left": groupScene([part("a", LEFT, RED, "g", { motion: slide })], {
    g: turn,
  }),
  "a group with a picture in other colors that turns": groupScene(
    [
      part("a", "M0 0H60V40H0Z", RED, "g", {
        image: { src, width: 60, height: 40, sepia: 0.5 },
        transform: [1, 0, 0, 1, 20, 30],
      }),
      part("b", RIGHT, BLUE, "g"),
    ],
    { g: turn },
  ),
};

const allScenes = {
  ...Object.fromEntries(
    Object.entries({ ...scenes, ...filterScenes }).map(([name, shape]) => [name, sceneOf(shape)]),
  ),
  ...groupScenes,
};

describe("at a time of the motion, the canvas looks as the <img> of toAnimatedSVG does", () => {
  for (const [name, scene] of Object.entries(allScenes)) {
    it(name, async () => {
      const { canvas, drawing } = drawScene(scene);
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

describe("with loop, the canvas looks as the <img> does also after everything has started again", () => {
  const once = { duration: 1.6 } as const;
  const scene = groupScene(
    [
      part("a", LEFT, RED, "g", {
        motion: { type: "rotate", turns: 1, duration: 0.9, repeat: "loop" },
      }),
      part("b", RIGHT, BLUE, "g", {
        style: SHADOW,
        motion: { type: "scale", scale: 0.5, duration: 0.7, delay: 0.2, repeat: "alternate" },
      }),
      part("c", "M20 100H100", RED, "x", { style: PEN, motion: { type: "draw", ...once } }),
      part("d", "M70 10H100V35H70Z", GREEN, "x", {
        motion: { type: "draw", duration: 0.6, repeat: "loop" },
      }),
      part("f", "M20 110H100", GREEN, "x", {
        style: { ...PEN, strokeStyle: GREEN, lineWidth: 3 },
        motion: { type: "draw", to: "in-out", duration: 0.5, stay: 0.3, easing: "ease-out" },
      }),
      part("e", "M10 10H40V30H10Z", BLUE, "x", {
        motion: { type: "blink", duration: 0.9, repeat: "loop" },
      }),
      part("h", "M70 50H110V80H70Z", GREEN, "x", {
        filter: [{ ...mosaic, duration: 1 }, glitch],
      }),
    ],
    { g: { ...slide, duration: 1, delay: 0.3 } },
  );

  it.each([0.25, 1.05, 1.5, 1.85, 3.0])("%s s", async (seconds) => {
    const { drawing, canvas } = drawScene(scene);
    animate(drawing).play({ loop: true });
    vi.advanceTimersByTime(seconds * 1000);
    drawing.redraw();
    const svg = toAnimatedSVG(drawing, { loop: true });
    await expectSame(
      `loop.${seconds}`,
      rasterOf(canvas),
      await svgRaster(svgPausedAt(svg, seconds), SIZE, SIZE),
    );
  });
});

const pixelAt = ({ data, width }: ReturnType<typeof rasterOf>, x: number, y: number) => [
  ...data.slice((y * width + x) * 4, (y * width + x) * 4 + 3),
];

function expectColor(color: readonly number[], wanted: readonly number[]): void {
  const farthest = Math.max(...wanted.map((value, i) => Math.abs(value - (color[i] as number))));
  expect(farthest, `${color} is not ${wanted}`).toBeLessThanOrEqual(1);
}

describe("a group that moves", () => {
  it("fades as one picture: what lies below in the group does not show through", async () => {
    const { canvas, drawing } = drawScene(
      groupScene([part("a", LEFT, BLUE, "g"), part("b", RIGHT, RED, "g")], { g: fadeOut }),
    );
    animate(drawing).play();
    vi.advanceTimersByTime(1500);
    drawing.redraw();
    const canvasNow = rasterOf(canvas);
    const svgNow = await svgRaster(svgPausedAt(toAnimatedSVG(drawing), 1.5), SIZE, SIZE);
    for (const raster of [canvasNow, svgNow]) {
      const [overlap, redAlone] = [pixelAt(raster, 52, 65), pixelAt(raster, 85, 70)];
      expect(redAlone).not.toEqual([228, 87, 46]);
      expectColor(overlap, redAlone);
    }
  });

  it("is not cut off where it goes, in the SVG of an infinite canvas", async () => {
    const { drawing } = drawScene(
      groupScene(
        [part("a", LEFT, RED, "g", { style: SHADOW }), part("b", RIGHT, BLUE, "g")],
        { g: { type: "move", x: 200, y: -90, ...times } },
        { infinite: true },
      ),
    );
    const svg = toAnimatedSVG(drawing);
    const [x, y, width, height] = (/viewBox="([^"]*)"/.exec(svg)?.[1] ?? "").split(" ").map(Number);
    const end = await svgRaster(svgPausedAt(svg, 2.499), width as number, height as number);
    const at = (left: number, top: number) =>
      pixelAt(end, left - (x as number), top - (y as number));
    expectColor(at(222, -48), [228, 87, 46]);
    expectColor(at(292, -8), [25, 113, 194]);
    const start = await svgRaster(svgPausedAt(svg, 0), width as number, height as number);
    expectColor(pixelAt(start, 22 - (x as number), 42 - (y as number)), [228, 87, 46]);
  });
});

describe("the SVG in a page", () => {
  afterEach(() => commands.reduceMotion(false));

  const still = { duration: 100, delay: 50 } as const;
  it("has no filter for less motion", async () => {
    const { drawing } = drawScene(sceneOf({ filter: [{ ...mosaic, duration: 100 }, glitch] }));
    const page = document.createElement("div");
    document.body.append(page);
    page.innerHTML = toAnimatedSVG(drawing);
    const root = page.querySelector("svg") as SVGSVGElement;
    root.pauseAnimations();
    root.setCurrentTime(0.25);
    const filters = () =>
      [...root.querySelectorAll(".p2d-moving")].map((one) => getComputedStyle(one).filter);
    expect(filters()).toEqual(['url("#p2d-glitch-a")', 'url("#p2d-mosaic-a")']);
    await commands.reduceMotion(true);
    expect(filters()).toEqual(["none", "none"]);
  });

  const kinds: Record<string, ShapeMotion> = {
    "a move": { type: "move", x: 30, y: -20, ...still },
    "a turn": { type: "rotate", turns: 0.4, ...still },
    "a scale": { type: "scale", scale: 1.6, ...still },
    "a fade in": { type: "fade", to: "in", ...still },
    "a drawing": { type: "draw", ...still },
    "a morph from another form": { type: "morph", d: "M0 0L60 15L0 30Z", to: "in", ...still },
    "a morph": { type: "morph", d: "M0 0L60 15L0 30Z", ...still },
  };

  it.each(Object.entries(kinds))(
    "stands still for less motion, all of it: %s",
    async (_, motion) => {
      const { drawing } = drawScene(sceneOf({ motion }));
      const page = document.createElement("div");
      document.body.append(page);
      const lookOf = (svg: string) => {
        page.innerHTML = svg;
        const root = page.querySelector("svg") as SVGSVGElement;
        root.pauseAnimations();
        root.setCurrentTime(100);
        const moving = [...root.querySelectorAll(".p2d-moving")];
        return JSON.stringify([
          [...root.querySelectorAll("path:not(mask *)")].flatMap((path) => {
            const { x, y, width, height } = path.getBoundingClientRect();
            const isShown = width > 0 || height > 0;
            return isShown ? [[x, y, width, height].map(Math.round)] : [];
          }),
          moving.map((each) => Number(getComputedStyle(each).opacity)),
          moving.map((each) => Number.parseFloat(getComputedStyle(each).strokeDashoffset)),
        ]);
      };
      const svg = toAnimatedSVG(drawing);
      const atRest = lookOf(svg.replace(/<(?:set|animate)[^>]*>/g, ""));
      expect(lookOf(svg)).not.toBe(atRest);
      await commands.reduceMotion(true);
      expect(lookOf(svg)).toBe(atRest);
    },
  );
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
// 時間を測るための一時的な行
