import type { ShapeDraft } from "path2draw";
import { describe, expect, it } from "vitest";
import { drawnOnce, tracedOnce } from "../../testing/traced.ts";
import {
  inkOfCrayons,
  inkOfThinPens,
  mascotLogo,
  photoOfCrayons,
  photoOfThinPens,
} from "./samples.ts";

type Picture = HTMLCanvasElement;
type Look = (data: Uint8ClampedArray, i: number) => boolean;
type At = readonly [x: number, y: number];

const lineart = (sample: () => Picture) => tracedOnce(sample, { method: "lineart" });

function layer({ width, height }: Picture) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  return canvas.getContext("2d", { willReadFrequently: true })!;
}

const pixelsOf = (ctx: CanvasRenderingContext2D) =>
  ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;

function drawnOnNothing(shapes: readonly ShapeDraft[], size: Picture) {
  const ctx = layer(size);
  for (const { d, style } of shapes) {
    const path = new Path2D(d as string);
    Object.assign(ctx, style);
    if (style!.fillStyle) ctx.fill(path);
    else ctx.stroke(path);
  }
  return pixelsOf(ctx);
}

const isOpaque: Look = (data, i) => data[i + 3]! >= 128;
const isClear: Look = (data, i) => data[i + 3]! === 0;
const isNotWhite: Look = (data, i) => Math.min(data[i]!, data[i + 1]!, data[i + 2]!) < 128;

function copyOf(picture: Picture) {
  const ctx = layer(picture);
  ctx.drawImage(picture, 0, 0);
  return pixelsOf(ctx);
}

function shareOf(
  truth: Uint8ClampedArray,
  isCounted: Look,
  traced: Uint8ClampedArray,
  isRight: Look,
) {
  let [counted, right] = [0, 0];
  for (let i = 0; i < truth.length; i += 4) {
    if (!isCounted(truth, i)) continue;
    counted++;
    if (isRight(traced, i)) right++;
  }
  return right / counted;
}

function onTurnedSheet(x: number, y: number): At {
  const [middle, turn] = [450, -0.03];
  const [dx, dy] = [x - middle, y - middle];
  return [
    middle + dx * Math.cos(turn) - dy * Math.sin(turn),
    middle + dx * Math.sin(turn) + dy * Math.cos(turn),
  ];
}

const isLine = ({ style }: ShapeDraft) => !!style?.strokeStyle;
const colorOf = ({ style }: ShapeDraft) => String(style?.fillStyle ?? style?.strokeStyle);

function nameOf(color: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
  if (Math.max(r, g, b) - Math.min(r, g, b) < 40) return "black";
  if (b > r) return "blue";
  return g > r * 0.78 ? "yellow" : g > r * 0.4 ? "orange" : "red";
}

const colorNames = (shapes: readonly ShapeDraft[]) =>
  [...new Set(shapes.map((shape) => nameOf(colorOf(shape))))].sort();

function holdsPoint({ d, style }: ShapeDraft, [x, y]: At): boolean {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.lineWidth = style!.lineWidth ?? 1;
  const path = new Path2D(d as string);
  return style!.fillStyle ? ctx.isPointInPath(path, x, y) : ctx.isPointInStroke(path, x, y);
}

function groupsOf(shapes: readonly ShapeDraft[]) {
  const byId = new Map<string, ShapeDraft[]>();
  for (const shape of shapes) {
    const id = shape.groups?.join() ?? "";
    byId.set(id, [...(byId.get(id) ?? []), shape]);
  }
  return byId;
}

describe.each([
  ["a photo of crayons", photoOfCrayons, inkOfCrayons, isOpaque],
  ["a logo", mascotLogo, mascotLogo, isNotWhite],
  ["a photo of thin pens", photoOfThinPens, inkOfThinPens, isOpaque],
] as const)("the line art of %s", (_, sample, ink, isInk) => {
  it("covers the ink, within the limits of shapes and of the length of a path", async () => {
    const shapes = await lineart(sample);
    expect(shapes.length).toBeLessThanOrEqual(500);
    for (const { d } of shapes) expect(String(d).length).toBeLessThanOrEqual(60_000);
    const truth = drawnOnce(ink);
    const covered = shareOf(copyOf(truth), isInk, drawnOnNothing(shapes, truth), isOpaque);
    expect(covered).toBeGreaterThan(0.9);
  });
});

describe("the line art of a photo of crayons", () => {
  const EYE = onTurnedSheet(395, 430);
  const MOUTH = onTurnedSheet(450, 515);
  const LETTER = onTurnedSheet(130, 108);

  it("is blue, yellow and black, the character and the letters each a group", async () => {
    const shapes = await lineart(photoOfCrayons);
    expect(colorNames(shapes)).toEqual(["black", "blue", "yellow"]);
    expect(new Set(shapes.map(colorOf)).size).toBe(3);
    const groups = [...groupsOf(shapes)];
    expect(groups).toHaveLength(2);
    expect(groups.every(([id]) => id)).toBe(true);
    const [character, letters] = groups.map(([, own]) => own) as [ShapeDraft[], ShapeDraft[]];
    expect(character.some((shape) => holdsPoint(shape, EYE))).toBe(true);
    expect(colorNames(letters)).toEqual(["black"]);
    const drawn = drawnOnNothing(letters, drawnOnce(photoOfCrayons));
    let nearLetters = 0;
    for (let i = 3; i < drawn.length; i += 4) {
      if (!drawn[i]) continue;
      const at = (i - 3) / 4;
      const apart = Math.hypot((at % 900) - LETTER[0], Math.floor(at / 900) - LETTER[1]);
      expect(apart).toBeLessThan(120);
      nearLetters++;
    }
    expect(nearLetters).toBeGreaterThan(500);
  });

  it("has nothing where the desk and the piece of another drawing were", async () => {
    const photo = drawnOnce(photoOfCrayons);
    const drawn = drawnOnNothing(await lineart(photoOfCrayons), photo);
    for (let y = 0; y < 900; y++) {
      for (let x = 0; x < 900; x++) {
        const isDesk = x < 15 || y < 10 || (x > 780 && y > 780);
        if (isDesk && drawn[(y * 900 + x) * 4 + 3]) throw new Error(`a shape at ${x} ${y}`);
      }
    }
  });

  it("has a blue area without a hole, and the eyes and the mouth above it", async () => {
    const photo = drawnOnce(photoOfCrayons);
    const shapes = await lineart(photoOfCrayons);
    const isBlueArea = (shape: ShapeDraft) => !isLine(shape) && nameOf(colorOf(shape)) === "blue";
    const drawn = drawnOnNothing(shapes.filter(isBlueArea), photo);
    let [inside, empty] = [0, 0];
    for (let y = 0; y < 900; y++) {
      for (let x = 0; x < 900; x++) {
        const [dx, dy] = [x - onTurnedSheet(450, 470)[0], y - onTurnedSheet(450, 470)[1]];
        if (Math.hypot(dx, dy) > 165) continue;
        inside++;
        if (!drawn[(y * 900 + x) * 4 + 3]) empty++;
      }
    }
    expect(empty / inside).toBeLessThan(0.02);
    const lastBlue = shapes.findLastIndex(isBlueArea);
    for (const point of [EYE, onTurnedSheet(505, 430), MOUTH]) {
      const above = shapes.findIndex(
        (shape) => nameOf(colorOf(shape)) === "black" && holdsPoint(shape, point),
      );
      expect(above).toBeGreaterThan(lastBlue);
    }
  });
});

describe("the line art of a logo", () => {
  it("is a few shapes in the four colors of the logo", async () => {
    const shapes = await lineart(mascotLogo);
    expect(colorNames(shapes)).toEqual(["black", "blue", "red", "yellow"]);
    expect(new Set(shapes.map(colorOf)).size).toBe(4);
    expect(shapes.length).toBeLessThanOrEqual(12);
  });
});

describe("the line art of a photo of thin pens", () => {
  it("is lines, with nothing between those that run side by side", async () => {
    const shapes = await lineart(photoOfThinPens);
    expect(shapes.filter(isLine).length).toBeGreaterThanOrEqual(8);
    const person = shapes.filter((shape) => nameOf(colorOf(shape)) === "red");
    const truth = drawnOnce(inkOfThinPens);
    const empty = shareOf(copyOf(truth), isClear, drawnOnNothing(person, truth), isClear);
    expect(empty).toBeGreaterThan(0.98);
  });

  it("fills the triangle whose inside is colored in lightly", async () => {
    const shapes = await lineart(photoOfThinPens);
    const area = shapes.find((shape) => !isLine(shape) && holdsPoint(shape, [485, 670]));
    expect(nameOf(colorOf(area!))).toBe("orange");
    for (const corner of [
      [445, 640],
      [525, 640],
      [485, 722],
    ] as const) {
      expect(holdsPoint(area!, corner)).toBe(true);
    }
  });
});
