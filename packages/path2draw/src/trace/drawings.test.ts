import { describe, expect, it } from "vitest";
import { inBox, type Picture, picture } from "../../testing/picture.ts";
import { findDrawings } from "./drawings.ts";
import { INK_LEVEL } from "./inks.ts";

const [WIDTH, HEIGHT] = [320, 240];
const RED = [200, 40, 40] as const;

const find = (of: Picture) => findDrawings(of, { colors: 6, smallest: 4 }, () => undefined);

const shadedPaper = (x: number) => 235 - x / 4;

type Box = Parameters<typeof inBox>;

const grown = ([left, top, right, bottom]: Box, by: number): Box => [
  left - by,
  top - by,
  right + by,
  bottom + by,
];

function pixelsOf(of: Picture, isCounted: (x: number, y: number) => boolean): number[] {
  const pixels: number[] = [];
  for (let y = 0; y < of.height; y++) {
    for (let x = 0; x < of.width; x++) if (isCounted(x, y)) pixels.push(y * of.width + x);
  }
  return pixels;
}

describe("the ink of a drawing on paper", () => {
  const square: Box = [120, 80, 180, 140];

  it("is the red square and nothing of gray paper that gets darker to one side", async () => {
    const isSquare = inBox(...square);
    const photo = picture(WIDTH, HEIGHT, (x, y) => (isSquare(x, y) ? RED : shadedPaper(x)));
    const { field, inked } = await find(photo);
    const isNearSquare = inBox(...grown(square, 2));
    const paper = pixelsOf(photo, (x, y) => !isNearSquare(x, y));
    expect(Math.max(...paper.map((at) => inked.level[at] as number))).toBeLessThan(INK_LEVEL);
    expect(paper.every((at) => inked.label[at] === 0)).toBe(true);
    expect(Math.min(...paper.map((at) => field.whitened[at * 3] as number))).toBeGreaterThan(245);
    const inside = pixelsOf(photo, inBox(...grown(square, -2)));
    expect(new Set(inside.map((at) => inked.label[at]))).toEqual(new Set([1]));
    expect(inked.colors[1]).toMatch(/^#[c-f].[0-4].[0-4].$/);
    expect(inked.black).toBe(0);
  });

  it("is nothing of the dark desk beside the sheet", async () => {
    const DESK = 40;
    const isSquare = inBox(...square);
    const grain = (x: number, y: number) => ((x * 7919 + y * 104729) % 9) - 4;
    const photo = picture(WIDTH, HEIGHT, (x, y) => {
      if (x < DESK) return [70 + grain(x, y), 48 + grain(x, y), 30];
      return isSquare(x, y) ? RED : shadedPaper(x);
    });
    const { field, inked } = await find(photo);
    const desk = pixelsOf(photo, (x) => x < DESK);
    expect(desk.every((at) => field.offSheet[at] === 1 && inked.level[at] === 0)).toBe(true);
    expect(pixelsOf(photo, (x, y) => !isSquare(x, y)).every((at) => inked.label[at] === 0)).toBe(
      true,
    );
    expect(inked.label[100 * WIDTH + 150]).toBe(1);
  });

  it("is a light yellow square too", async () => {
    const isSquare = inBox(...square);
    const photo = picture(WIDTH, HEIGHT, (x, y) =>
      isSquare(x, y) ? [255, 236, 70] : shadedPaper(x),
    );
    const { inked } = await find(photo);
    const inside = pixelsOf(photo, inBox(...grown(square, -2)));
    expect(inside.every((at) => inked.label[at] === 1)).toBe(true);
  });

  it("is the black line, without the faint gray band of a fold", async () => {
    const isFold = inBox(0, 60, WIDTH, 63);
    const isLine = inBox(40, 150, 280, 155);
    const photo = picture(WIDTH, HEIGHT, (x, y) => {
      if (isLine(x, y)) return 30;
      return shadedPaper(x) * (isFold(x, y) ? 0.65 : 1);
    });
    const { inked } = await find(photo);
    expect(inked.black).toBe(1);
    const fold = pixelsOf(photo, isFold);
    expect(Math.min(...fold.map((at) => inked.level[at] as number))).toBeGreaterThan(INK_LEVEL);
    expect(pixelsOf(photo, (x, y) => !isLine(x, y)).every((at) => inked.label[at] === 0)).toBe(
      true,
    );
    expect(pixelsOf(photo, isLine).every((at) => inked.label[at] === 1)).toBe(true);
  });
});

describe("the objects of a drawing", () => {
  const corner = (x: number, y: number) =>
    inBox(60, 60, 70, 200)(x, y) || inBox(60, 190, 200, 200)(x, y);
  const eye: Box = [95, 155, 105, 165];
  const other: Box = [300, 60, 340, 100];
  const atEdge: Box = [388, 250, 400, 262];
  const drawing = () =>
    picture(400, 300, (x, y) =>
      corner(x, y) || [eye, other, atEdge].some((box) => inBox(...box)(x, y)) ? 20 : 255,
    );
  const middleOf = ([left, top, right, bottom]: Box) =>
    Math.floor((top + bottom) / 2) * 400 + Math.floor((left + right) / 2);

  it("are two for two drawings apart, the larger first", async () => {
    const { objects } = await find(drawing());
    expect(objects.kept).toHaveLength(2);
    expect(objects.objectAt[65 * 400 + 65]).toBe(objects.kept[0]);
    expect(objects.objectAt[middleOf(other)]).toBe(objects.kept[1]);
  });

  it("have a dot inside the hull of the largest as a part of it", async () => {
    const { inked, objects } = await find(drawing());
    expect(inked.label[middleOf(eye)]).toBe(1);
    expect(objects.objectAt[middleOf(eye)]).toBe(objects.kept[0]);
  });

  it("leave out a small drawing that touches the edge of the picture", async () => {
    const { inked, objects } = await find(drawing());
    expect(inked.label[middleOf(atEdge)]).toBe(0);
    expect(objects.kept).not.toContain(objects.objectAt[middleOf(atEdge)]);
  });

  it("are none on empty paper", async () => {
    const { objects } = await find(picture(WIDTH, HEIGHT, (x) => shadedPaper(x)));
    expect(objects.kept).toEqual([]);
  });
});
