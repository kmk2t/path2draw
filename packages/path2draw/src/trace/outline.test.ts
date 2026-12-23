import { describe, expect, it } from "vitest";
import type { Point } from "../core/stroke.ts";
import { findAreas } from "./areas.ts";
import { findOutlines } from "./outline.ts";

const noPause = () => undefined;

/** `#` is ink; the threshold is halfway between ink and background */
async function outlinesOf(rows: readonly string[], smallest = 1) {
  const width = rows[0]?.length ?? 0;
  const level = Uint8Array.from(rows.join(""), (pixel) => (pixel === "#" ? 200 : 0));
  const ink = { level, threshold: 100 };
  const areas = await findAreas(ink, width, rows.length, smallest, noPause);
  return findOutlines(ink, areas, width, rows.length, smallest, noPause);
}

const signedArea = (points: readonly Point[]) =>
  points.reduce((sum, p, i) => {
    const next = points[(i + 1) % points.length] as Point;
    return sum + (p.x * next.y - p.y * next.x) / 2;
  }, 0);

describe("findOutlines", () => {
  it("goes around the ink one way and around a hole the other way", async () => {
    const [, ofArea] = await outlinesOf(["......", ".####.", ".#..#.", ".####.", "......"]);
    expect(ofArea?.map((outline) => Math.sign(signedArea(outline)))).toEqual([1, -1]);
  });

  it("follows ink up to the edges of the image", async () => {
    const [, ofArea] = await outlinesOf(["###", "###"]);
    const xs = ofArea?.[0]?.map((p) => p.x) ?? [];
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, 3]);
  });

  it("makes one outline of ink that touches at a corner, and leaves small holes out", async () => {
    const [, touching] = await outlinesOf(["#..", ".#.", "..#"]);
    expect(touching).toHaveLength(1);
    const [, filled] = await outlinesOf(["###", "#.#", "###"], 2);
    expect(filled).toHaveLength(1);
  });
});
