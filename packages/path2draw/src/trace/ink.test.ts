import { describe, expect, it } from "vitest";
import { inBox, picture } from "../../testing/picture.ts";
import { findInk, spreadPaper } from "./ink.ts";

const noPause = () => undefined;

async function isInk(width: number, height: number, grayAt: (x: number, y: number) => number) {
  const ink = await findInk(picture(width, height, grayAt), noPause);
  return (x: number, y: number) => !!ink && (ink.level[y * width + x] as number) >= ink.threshold;
}

describe("findInk", () => {
  it("finds a line in and out of a shadow that comes in from the edge", async () => {
    const line = inBox(40, 100, 360, 106);
    const at = await isInk(400, 300, (x, y) => {
      const light = 235 - x / 10;
      return (line(x, y) ? 0.15 : 1) * light * (x > 200 ? 0.6 : 1);
    });
    expect([at(100, 103), at(300, 103)]).toEqual([true, true]);
    expect([at(100, 200), at(300, 200), at(199, 200), at(201, 200)]).toEqual(Array(4).fill(false));
  });

  it("finds all of a filled gray area", async () => {
    const area = inBox(120, 80, 280, 220);
    const at = await isInk(400, 300, (x, y) => (area(x, y) ? 0.62 : 1) * (240 - x / 10));
    expect([at(200, 150), at(125, 85), at(50, 150)]).toEqual([true, true, false]);
  });

  it("finds light lines on a dark board", async () => {
    const line = inBox(40, 100, 360, 108);
    const at = await isInk(400, 300, (x, y) => (line(x, y) ? 230 : 60 - x / 20));
    expect([at(200, 104), at(200, 200)]).toEqual([true, false]);
  });
});

describe("spreadPaper", () => {
  const row = (...paper: number[]) => ({
    columns: paper.length,
    rows: 3,
    paper: Float32Array.from([...paper.map(() => 200), ...paper, ...paper.map(() => 200)]),
  });

  it("keeps paper that gets darker little by little", () => {
    const tiles = { columns: 5, rows: 1, paper: Float32Array.of(200, 180, 160, 145, 130) };
    expect([...spreadPaper(tiles)]).toEqual([200, 180, 160, 145, 130]);
  });

  it("gives an area that is dark all at once the brightness of the paper around it", () => {
    expect([...spreadPaper(row(200, 120, 120, 200)).subarray(4, 8)]).toEqual([200, 200, 200, 200]);
  });

  it("takes it for a shadow when it reaches the edge, unless it is as dark as ink", () => {
    expect([...spreadPaper(row(200, 200, 120, 120)).subarray(4, 8)]).toEqual([200, 200, 120, 120]);
    expect([...spreadPaper(row(200, 200, 30, 30)).subarray(4, 8)]).toEqual([200, 200, 200, 200]);
  });
});
