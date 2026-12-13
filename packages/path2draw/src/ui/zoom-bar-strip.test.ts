import { describe, expect, it } from "vitest";
import { stripUnderTheRoom } from "./zoom-bar-strip.ts";

const bar = { width: 134, height: 38, right: 8, bottom: 8 };
const NEEDED = 8 + 38 + 8;

describe("stripUnderTheRoom", () => {
  it("is the whole strip for a paper as tall as the room, with margins at its sides too small for the bar", () => {
    expect(stripUnderTheRoom({ width: 1154, height: 724 }, { width: 1280, height: 960 }, bar)).toBe(
      NEEDED,
    );
  });

  it("is 0 where the margin under the paper holds the bar", () => {
    expect(stripUnderTheRoom({ width: 856, height: 724 }, { width: 1200, height: 800 }, bar)).toBe(
      0,
    );
  });

  it("is 0 where the margin at the side holds the bar", () => {
    expect(stripUnderTheRoom({ width: 1600, height: 724 }, { width: 1280, height: 960 }, bar)).toBe(
      0,
    );
  });

  it("is 0 for a paper that fills the room", () => {
    expect(stripUnderTheRoom({ width: 1154, height: 724 }, { width: 1154, height: 724 }, bar)).toBe(
      0,
    );
  });

  it("is only as tall as the margin under the paper is short of the bar", () => {
    const room = { width: 900, height: 724 };
    const paper = { width: 900, height: 640 };
    const down = (724 - 640) / 2;
    const strip = stripUnderTheRoom(room, paper, bar);
    expect(strip).toBeGreaterThan(0);
    expect(strip).toBeLessThan(NEEDED);
    expect(strip).toBe(Math.ceil(2 * NEEDED - 2 * down));
  });

  it("leaves the bar the room under the paper it shows in the rest of the room", () => {
    for (const height of [700, 724, 760, 800]) {
      const room = { width: 1100, height };
      const paper = { width: 1280, height: 960 };
      const strip = stripUnderTheRoom(room, paper, bar);
      const rest = height - strip;
      const shown = Math.min(rest, (room.width * paper.height) / paper.width);
      expect(strip + (rest - shown) / 2).toBeGreaterThanOrEqual(NEEDED - 1);
    }
  });

  it("is 0 without a bar", () => {
    expect(
      stripUnderTheRoom(
        { width: 1154, height: 724 },
        { width: 1280, height: 960 },
        { ...bar, width: 0 },
      ),
    ).toBe(0);
  });
});
