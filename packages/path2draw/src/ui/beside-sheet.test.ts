import { describe, expect, it } from "vitest";
import { shiftBesideSheet } from "./beside-sheet.ts";

const canvas = { width: 400, height: 800 };
const room = { left: 0, top: 60, right: 400, bottom: 700 };
const below = { side: "bottom", edge: 450 } as const;
const shapes = (top: number, bottom: number) => ({ left: 100, right: 200, top, bottom });

describe("shiftBesideSheet", () => {
  it("leaves the canvas where the shapes are clear of the sheet", () => {
    expect(shiftBesideSheet(shapes(100, 438), room, canvas, below)).toEqual({ x: 0, y: 0 });
  });

  it("moves the canvas up by what the sheet hides, with room for the frame", () => {
    expect(shiftBesideSheet(shapes(400, 500), room, canvas, below)).toEqual({ x: 0, y: -62 });
  });

  it("keeps the top of shapes larger than what is left in view", () => {
    expect(shiftBesideSheet(shapes(100, 700), room, canvas, below)).toEqual({ x: 0, y: -28 });
    expect(shiftBesideSheet(shapes(20, 700), room, canvas, below)).toEqual({ x: 0, y: 0 });
  });

  it("moves no further than the sheet covers the canvas", () => {
    expect(shiftBesideSheet(shapes(900, 950), room, canvas, below)).toEqual({ x: 0, y: -350 });
  });

  it("does not move for a sheet outside the canvas", () => {
    expect(shiftBesideSheet(shapes(700, 790), room, canvas, { side: "bottom", edge: 820 })).toEqual(
      { x: 0, y: 0 },
    );
  });

  it("moves to the left of a sheet at the right", () => {
    const wide = { width: 800, height: 380 };
    const at = { left: 500, right: 600, top: 100, bottom: 200 };
    expect(
      shiftBesideSheet(at, { left: 60, top: 0, right: 740, bottom: 380 }, wide, {
        side: "right",
        edge: 480,
      }),
    ).toEqual({ x: -132, y: 0 });
  });
});
