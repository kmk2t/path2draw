import { draw, imageShape, moveTool, type ShapeDraft } from "path2draw";
import { traceImage } from "path2draw/trace";
import { describe, expect, it } from "vitest";
import { server } from "vitest/browser";
import { $, button, fire, frames, openPage, uncaptured } from "../../testing/page.ts";
import { describeMachine, machineNow } from "../../testing/speed.ts";
import { eventually } from "../../testing/wait.ts";
import html from "./index.html?raw";
import {
  coloredLogo,
  inkOfColoredPens,
  inkOfPaperDrawing,
  logo,
  photoOfColoredPens,
  photoOfCrayons,
  photoOfFruit,
  photoOfPaper,
} from "./samples.ts";

type Picture = HTMLCanvasElement;

function blank({ width, height }: Pick<Picture, "width" | "height">, color = "#fff") {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return ctx;
}

const isDarkAt = (ctx: CanvasRenderingContext2D) => {
  const { data } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  return Uint8Array.from({ length: data.length / 4 }, (_, i) => (data[i * 4]! < 128 ? 1 : 0));
};

type Labels = Uint8Array | Int32Array;

function differentShareAwayFromEdges(truth: Labels, traced: Labels, width: number): number {
  const EDGE = 2;
  let different = 0;
  truth.forEach((own, i) => {
    if (traced[i] === own) return;
    for (let y = -EDGE; y <= EDGE; y++) {
      for (let x = -EDGE; x <= EDGE; x++) {
        const near = truth[i + y * width + x];
        if (near !== undefined && near !== own) return;
      }
    }
    different++;
  });
  return different / truth.length;
}

describe("the shapes over the sample", () => {
  const SHARE_OF_ONE_SHORT_LINE = 0.0002;
  const DIFFERENT_SHARE_LIMIT = SHARE_OF_ONE_SHORT_LINE / 2;

  it.each([
    ["photo", photoOfPaper, inkOfPaperDrawing],
    ["logo", logo, logo],
  ])("%s: cover its ink and nothing else", async (_, sample, ink) => {
    const picture = sample();
    const truth = blank(picture);
    truth.drawImage(ink(), 0, 0);
    const traced = blank(picture);
    traced.fillStyle = "#000";
    for (const shape of await traceImage(picture)) traced.fill(new Path2D(shape.d as string));
    const share = differentShareAwayFromEdges(isDarkAt(truth), isDarkAt(traced), picture.width);
    expect(share).toBeLessThanOrEqual(DIFFERENT_SHARE_LIMIT);
  });
});

const pixelsOf = (ctx: CanvasRenderingContext2D) =>
  ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;

function drawnOn(color: string, size: Picture, shapes: readonly ShapeDraft[]) {
  const ctx = blank(size, color);
  for (const shape of shapes) {
    const path = new Path2D(shape.d as string);
    const { fillStyle, ...stroke } = shape.style!;
    Object.assign(ctx, fillStyle ? { fillStyle } : stroke);
    if (fillStyle) ctx.fill(path);
    else ctx.stroke(path);
  }
  return pixelsOf(ctx);
}

type Look = (data: Uint8ClampedArray, i: number) => number;

const LOGO_COLORS = [0xffffff, 0xe03131, 0x1971c2, 0xfab005, 0x212529];

const logoColor: Look = (data, i) => {
  const apart = LOGO_COLORS.map((color) =>
    Math.hypot(
      data[i]! - (color >> 16),
      data[i + 1]! - ((color >> 8) & 255),
      data[i + 2]! - (color & 255),
    ),
  );
  return apart.indexOf(Math.min(...apart));
};

const penColor: Look = (data, i) => {
  const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
  const [low, high] = [Math.min(r, g, b), Math.max(r, g, b)];
  if (low > 250) return 0;
  if (high - low < high / 3) return 1;
  return high === r ? 2 : high === g ? 3 : 4;
};

const looksOf = (data: Uint8ClampedArray, look: Look) =>
  Int32Array.from({ length: data.length / 4 }, (_, i) => look(data, i * 4));

function seamsBetweenColors(truth: Picture, shapes: readonly ShapeDraft[]) {
  const EDGE = 2;
  const { width } = truth;
  const own = blank(truth);
  own.drawImage(truth, 0, 0);
  const color = looksOf(pixelsOf(own), logoColor);
  const onWhite = drawnOn("#fff", truth, shapes);
  const onBlack = drawnOn("#000", truth, shapes);
  let boundary = 0;
  let through = 0;
  color.forEach((_, i) => {
    const around = new Set<number>();
    for (let y = -EDGE; y <= EDGE; y++) {
      for (let x = -EDGE; x <= EDGE; x++) around.add(color[i + y * width + x] ?? 0);
    }
    if (around.has(0) || around.size < 2) return;
    boundary++;
    if ([0, 1, 2].some((c) => Math.abs(onWhite[i * 4 + c]! - onBlack[i * 4 + c]!) > 8)) through++;
  });
  return { boundary, through };
}

async function loaded(src: string): Promise<Picture> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const ctx = blank(image);
  ctx.drawImage(image, 0, 0);
  return ctx.canvas;
}

describe("a net that is one area, with too many holes for one shape", () => {
  it.each([
    ["areas", 0.5],
    ["photo", 1],
  ] as const)("shows no line where it is cut (%s)", async (method, detail) => {
    const [width, height, step] = [1500, 1000, 26];
    const net = blank({ width, height });
    net.strokeStyle = "#000";
    net.lineWidth = 7;
    for (let at = step; at < width; at += step) {
      net.stroke(new Path2D(`M${at} 10q8 250 0 490t0 490M10 ${at}q370 8 740 0t740 0`));
    }
    const shapes = await traceImage(net.canvas, { method, detail, colors: 2 });
    const black = shapes.filter(({ style }) => style!.fillStyle! < "#404040");
    expect(black.length).toBeGreaterThan(1);
    const [truth, traced] = [pixelsOf(net), drawnOn("#fff", net.canvas, shapes)];
    let inside = 0;
    let wrong = 0;
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const own = truth[(y * width + x) * 4]!;
        const isFlat = [-2, -1, 1, 2].every(
          (by) =>
            truth[(y * width + x + by) * 4] === own && truth[((y + by) * width + x) * 4] === own,
        );
        if (!isFlat || (own && own < 255)) continue;
        inside++;
        if (Math.abs(traced[(y * width + x) * 4]! - own) > 24) wrong++;
      }
    }
    expect(inside).toBeGreaterThan(width * height * 0.2);
    expect(wrong).toBe(0);
  });
});

describe("the shapes of a few colors over the sample", () => {
  const DIFFERENT_SHARE_LIMIT = 0.0001;

  function differentShare(truth: Picture, shapes: readonly ShapeDraft[], look: Look) {
    const own = blank(truth);
    own.drawImage(truth, 0, 0);
    return differentShareAwayFromEdges(
      looksOf(pixelsOf(own), look),
      looksOf(drawnOn("#fff", truth, shapes), look),
      truth.width,
    );
  }

  it.each([
    ["colored pens", photoOfColoredPens, inkOfColoredPens, penColor],
    ["colored logo", coloredLogo, coloredLogo, logoColor],
  ])("%s: cover each color and nothing else", async (_, sample, ink, look) => {
    const shapes = await traceImage(sample(), { colors: 8 });
    expect(differentShare(ink(), shapes, look)).toBeLessThanOrEqual(DIFFERENT_SHARE_LIMIT);
  });

  it("leaves no seam where two colors of the logo meet", async () => {
    const logoOfColors = coloredLogo();
    const seams = seamsBetweenColors(logoOfColors, await traceImage(logoOfColors, { colors: 8 }));
    expect(seams.boundary).toBeGreaterThan(1000);
    expect(seams.through).toBe(0);
  });

  it.each([3, 6, 16])("covers the crayons on paper on a desk (colors: %i)", async (colors) => {
    const photo = photoOfCrayons();
    const drawn = drawnOn("#fff", photo, await traceImage(photo, { colors }));
    const middleOf = (left: number, top: number) => {
      const SIDE = 60;
      const sum = [0, 0, 0];
      let covered = 0;
      for (let y = top; y < top + SIDE; y++) {
        for (let x = left; x < left + SIDE; x++) {
          const i = (y * photo.width + x) * 4;
          if (drawn[i + 2]! > 250) continue;
          covered++;
          for (let c = 0; c < 3; c++) sum[c]! += drawn[i + c]!;
        }
      }
      const [r, , b] = sum.map((v) => v / covered) as [number, number, number];
      return { share: covered / SIDE ** 2, blueness: b - r };
    };
    const [blue, yellow] = [middleOf(421, 440), middleOf(414, 220)];
    expect(blue.share).toBeGreaterThan(0.5);
    expect(blue.blueness).toBeGreaterThan(30);
    expect(yellow.share).toBeGreaterThan(0.5);
    expect(yellow.blueness).toBeLessThan(-30);
  });

  it.each([2, 3, 6])(
    "draws no streak across the crayons: no control point flies off (colors: %i)",
    async (colors) => {
      const flungOff: string[] = [];
      for (const { d } of await traceImage(photoOfCrayons(), { colors })) {
        for (const [, curves] of (d as string).matchAll(/c([^a-z]+)/g)) {
          const numbers = curves!.match(/-?(\d*\.)?\d+/g)!.map(Number);
          for (let i = 0; i < numbers.length; i += 6) {
            const [x1, y1, x2, y2, x, y] = numbers.slice(i, i + 6) as number[];
            const reach = Math.max(Math.hypot(x1!, y1!), Math.hypot(x2! - x!, y2! - y!));
            if (reach > 2 * Math.hypot(x!, y!) + 8)
              flungOff.push(numbers.slice(i, i + 6).join(" "));
          }
        }
      }
      expect(flungOff).toEqual([]);
    },
  );

  it.each([8, 16])("makes no thin shape along the edges of a JPEG (colors: %i)", async (colors) => {
    const truth = coloredLogo();
    const board = blank({ width: 800, height: 600 }).canvas;
    const { image } = await imageShape(truth, draw(board, { width: 800, height: 600 }));
    expect(image?.src.startsWith("data:image/jpeg")).toBe(true);
    const fromJpeg = await traceImage(await loaded(image!.src), { colors });
    expect(fromJpeg).toHaveLength((await traceImage(truth, { colors })).length);
    expect(differentShare(truth, fromJpeg, logoColor)).toBeLessThanOrEqual(DIFFERENT_SHARE_LIMIT);
    expect(seamsBetweenColors(truth, fromJpeg).through).toBe(0);
  });
});

describe("the line art over the sample", () => {
  const DIFFERENT_SHARE_LIMIT = 0.0001;

  it.each([
    ["photo", photoOfPaper, inkOfPaperDrawing, 2, 20],
    ["logo", logo, logo, 2, 0],
    ["colored pens", photoOfColoredPens, inkOfColoredPens, 8, 20],
    ["colored logo", coloredLogo, coloredLogo, 8, 0],
  ] as const)("%s: cover its ink", async (name, sample, ink, colors, leastLines) => {
    const picture = sample();
    const shapes = await traceImage(picture, { method: "lineart", colors });
    expect(shapes.filter(({ style }) => style?.strokeStyle).length).toBeGreaterThanOrEqual(
      leastLines,
    );
    const look: Look =
      name === "colored pens"
        ? penColor
        : name === "colored logo"
          ? logoColor
          : (data, i) => (data[i]! < 128 ? 1 : 0);
    const truth = blank(picture);
    truth.drawImage(ink(), 0, 0);
    const share = differentShareAwayFromEdges(
      looksOf(pixelsOf(truth), look),
      looksOf(drawnOn("#fff", picture, shapes), look),
      picture.width,
    );
    expect(share).toBeLessThanOrEqual(DIFFERENT_SHARE_LIMIT);
  });
});

describe('the method "photo" over the sample', () => {
  const FAR = 90;

  it.each([
    ["fruit", photoOfFruit, 0.01],
    ["colored logo", coloredLogo, 0.005],
  ])("%s: covers all of it in colors like its own", async (_, sample, limit) => {
    const picture = sample();
    const shapes = await traceImage(picture, { method: "photo" });
    expect(new Set(shapes.map(({ style }) => style?.fillStyle)).size).toBeLessThanOrEqual(8);
    const own = blank(picture);
    own.drawImage(picture, 0, 0);
    const truth = pixelsOf(own);
    const onWhite = drawnOn("#fff", picture, shapes);
    const onBlack = drawnOn("#000", picture, shapes);
    let far = 0;
    let through = 0;
    for (let i = 0; i < truth.length; i += 4) {
      const [r, g, b] = [0, 1, 2].map((c) => onWhite[i + c]! - truth[i + c]!) as [
        number,
        number,
        number,
      ];
      if (Math.hypot(r, g, b) > FAR) far++;
      if (Math.abs(onWhite[i]! - onBlack[i]!) > 8) through++;
    }
    const share = far / (truth.length / 4);
    expect(through).toBe(0);
    expect(share).toBeLessThanOrEqual(limit);
  });
});

describe("the page trace", () => {
  it("selects the traced picture as one, also when one of its shapes is pressed", async () => {
    openPage(html);
    await import("./main.ts");
    const board = uncaptured($<HTMLCanvasElement>("#board"));
    const status = $("#status");
    await eventually(() => expect(status.textContent).toMatch(/^22 shapes/));

    button("logo").click();
    await eventually(() => expect(status.textContent).toMatch(/^4 shapes/));
    await frames();
    const pixels = () => board.toDataURL();
    const selected = pixels();
    fire(board, "pointerdown", 790, 10);
    fire(board, "pointerup", 790, 10);
    await frames();
    expect(pixels()).not.toBe(selected);
    const onBoard = (x: number, y: number) => {
      const scale = 800 / 900;
      return [x * scale, y * scale + (600 - 600 * scale) / 2] as const;
    };
    const onSquare = onBoard(90, 300);
    fire(board, "pointerdown", ...onSquare);
    fire(board, "pointerup", ...onSquare);
    await frames();
    expect(pixels()).toBe(selected);

    const method = $<HTMLSelectElement>("#method");
    button("photo").click();
    await eventually(() => expect(status.textContent).toMatch(/^22 shapes/));
    method.value = "lineart";
    method.dispatchEvent(new Event("change"));
    await eventually(() => expect(status.textContent).toMatch(/^\d+ shapes .* as \d groups$/));
    button("fruit").click();
    expect(method.value).toBe("photo");
    await eventually(() => expect(status.textContent).toMatch(/^\d+ shapes/));
    button("crayons").click();
    expect(method.value).toBe("cutout");
    await eventually(() => expect(status.textContent).toMatch(/^2 images/));
    button("thin-pens").click();
    expect(method.value).toBe("lineart");
    await eventually(() => expect(status.textContent).toMatch(/^\d+ shapes .* as 2 groups$/));
  });
});

describe.runIf(server.browser === "chromium")("speed, as on the development machine", () => {
  const ROUNDS = 3;

  async function bestMs(name: string, limit: number, round: () => Promise<number>) {
    let best = Infinity;
    for (let i = 0; i < ROUNDS && best >= limit; i++) {
      const machine = machineNow("shapes");
      const ms = await round();
      best = Math.min(best, ms / machine.slowness);
      console.info(`${name}: ${ms.toFixed(1)}ms on ${describeMachine(machine)}`);
    }
    return best;
  }

  it("traces a photo of 2000 pixels within a second", async () => {
    const LIMIT_MS = 1000;
    const photo = photoOfPaper();
    expect(Math.max(photo.width, photo.height)).toBe(2000);
    const ms = await bestMs("traceImage", LIMIT_MS, async () => {
      const started = performance.now();
      await traceImage(photo);
      return performance.now() - started;
    });
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it("traces colored pens of 2000 pixels within a second", async () => {
    const LIMIT_MS = 1000;
    const photo = photoOfColoredPens();
    expect(Math.max(photo.width, photo.height)).toBe(2000);
    const ms = await bestMs("traceImage, 8 colors", LIMIT_MS, async () => {
      const started = performance.now();
      await traceImage(photo, { colors: 8 });
      return performance.now() - started;
    });
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it.each([
    ["lineart", photoOfColoredPens, 8, 2500],
    ["lineart", photoOfCrayons, 6, 2500],
    ["photo", photoOfFruit, 8, 2000],
  ] as const)("traces with the method %s in time", async (method, sample, colors, LIMIT_MS) => {
    const photo = sample(2000);
    expect(Math.max(photo.width, photo.height)).toBe(2000);
    const ms = await bestMs(`traceImage, ${method}, ${colors} colors`, LIMIT_MS, async () => {
      const started = performance.now();
      await traceImage(photo, { method, colors });
      return performance.now() - started;
    });
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it("cuts a drawing out of a photo of 2000 pixels within a second and a half", async () => {
    const LIMIT_MS = 1500;
    const photo = photoOfCrayons(2000);
    const ms = await bestMs("traceImage, cutout", LIMIT_MS, async () => {
      const started = performance.now();
      expect(await traceImage(photo, { method: "cutout" })).toHaveLength(2);
      return performance.now() - started;
    });
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it("drags a group of as many shapes as there can be at 30 frames a second", async () => {
    const LIMIT_MS = 1000 / 30;
    const letters = blank({ width: 2000, height: 1500 });
    letters.fillStyle = "#222";
    letters.font = "70px serif";
    for (let y = 95; y < 1500; y += 95)
      letters.fillText("The quick brown fox jumps over ".repeat(3), 10, y);
    document.body.innerHTML = '<canvas style="width: 800px; height: 600px"></canvas>';
    const board = uncaptured($<HTMLCanvasElement>("canvas"));
    const drawing = draw(board, {
      width: 2000,
      height: 1500,
      background: "#fff",
      tool: moveTool(),
    });
    const ids = drawing.update(await traceImage(letters.canvas));
    expect(ids).toHaveLength(500);
    drawing.select(ids);
    await frames();

    const size = { width: 2000, height: 1500 };
    const middleOf = drawing.selection.bounds!;
    const isInk = isDarkAt(letters);
    const pressed = isInk.indexOf(1, 700 * size.width);
    const [x, y] = [(pressed % size.width) + 2, Math.floor(pressed / size.width)];
    const nextFrame = () => new Promise<number>((done) => requestAnimationFrame(done));
    fire(board, "pointerdown", x, y, {}, size);
    let moved = 0;
    const ms = await bestMs("one frame of the drag", LIMIT_MS, async () => {
      const times: number[] = [];
      let last = await nextFrame();
      for (let i = 0; i < 30; i++) {
        moved += 5;
        fire(board, "pointermove", x + moved, y, {}, size);
        const now = await nextFrame();
        times.push(now - last);
        last = now;
      }
      return times.sort((a, b) => a - b)[15]!;
    });
    fire(board, "pointerup", x + moved, y, {}, size);
    expect(drawing.selection.bounds!.x - middleOf.x).toBeGreaterThan(100);
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
