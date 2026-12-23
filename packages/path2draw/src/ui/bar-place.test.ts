import { describe, expect, it } from "vitest";
import { placeAboveFieldOrAtTheBottom, placeBar } from "./bar-place.ts";
import type { Edges } from "./clear-room.ts";

const edges = (left: number, top: number, right: number, bottom: number): Edges => ({
  left,
  top,
  right,
  bottom,
});

describe("placeAboveFieldOrAtTheBottom", () => {
  const room = edges(8, 60, 382, 400);
  const bar = { width: 150, height: 50 };

  it("is 8px above the field, at its left edge, and in the room at both sides", () => {
    expect(placeAboveFieldOrAtTheBottom({ left: 100, top: 200 }, bar, room)).toEqual({
      left: 100,
      top: 142,
    });
    expect(placeAboveFieldOrAtTheBottom({ left: -40, top: 200 }, bar, room).left).toBe(8);
    expect(placeAboveFieldOrAtTheBottom({ left: 350, top: 200 }, bar, room).left).toBe(232);
  });

  it("is at the bottom of the room when there is no room above, or the field is below the room", () => {
    expect(placeAboveFieldOrAtTheBottom({ left: 100, top: 118 }, bar, room).top).toBe(60);
    expect(placeAboveFieldOrAtTheBottom({ left: 100, top: 117 }, bar, room).top).toBe(350);
    expect(placeAboveFieldOrAtTheBottom({ left: 100, top: 900 }, bar, room).top).toBe(350);
  });
});

describe("placeBar", () => {
  const room = edges(8, 60, 382, 700);
  const bar = { width: 200, height: 50 };

  it("is 22px above the shapes, at their middle", () => {
    expect(placeBar(edges(100, 300, 300, 400), bar, room)).toEqual({ left: 100, top: 228 });
    expect(placeBar(edges(100, 132, 300, 232), bar, room).top).toBe(60);
  });

  it("is 22px below them when there is no room above", () => {
    expect(placeBar(edges(100, 131, 300, 231), bar, room)).toEqual({ left: 100, top: 253 });
    expect(placeBar(edges(100, 80, 300, 628), bar, room).top).toBe(650);
  });

  it("is in large shapes, near their lower edge, when there is no room above or below", () => {
    expect(placeBar(edges(20, 80, 370, 690), bar, room)).toEqual({ left: 95, top: 618 });
  });

  it("is 22px from the handle that rotates the shapes, on whatever side of them it is", () => {
    const shapes = edges(100, 300, 300, 400);
    expect(placeBar(shapes, bar, room, { left: 200, top: 272 }).top).toBe(200);
    expect(placeBar(edges(100, 140, 300, 240), bar, room, { left: 200, top: 112 }).top).toBe(262);
    expect(placeBar(edges(100, 120, 300, 220), bar, room, { left: 200, top: 248 }).top).toBe(270);
    const large = edges(20, 80, 370, 690);
    expect(placeBar(large, bar, room, { left: 195, top: 52 }).top).toBe(618);
    expect(placeBar(large, bar, room, { left: 300, top: 650 }).top).toBe(650);
    expect(placeBar(large, bar, room, { left: 340, top: 650 }).top).toBe(618);
  });

  it("is at the bottom of the room when the shapes go on beyond it", () => {
    expect(placeBar(edges(-500, -500, 900, 1500), bar, room)).toEqual({ left: 100, top: 650 });
  });

  it("is not on the upper corners of shapes that are too low to hold it", () => {
    const low = edges(8, 0, 382, 150);
    expect(placeBar(edges(100, 60, 300, 140), bar, low).top).toBe(100);
  });

  it("stays in the room at its left and right sides", () => {
    expect(placeBar(edges(10, 300, 40, 400), bar, room).left).toBe(8);
    expect(placeBar(edges(350, 300, 380, 400), bar, room).left).toBe(182);
  });

  it("stays in the room for shapes out of sight", () => {
    expect(placeBar(edges(100, -400, 300, -300), bar, room)).toEqual({ left: 100, top: 650 });
    expect(placeBar(edges(100, 900, 300, 1000), bar, room)).toEqual({ left: 100, top: 650 });
    expect(placeBar(edges(-900, 300, -700, 400), bar, room)).toEqual({ left: 8, top: 228 });
    expect(placeBar(edges(900, 300, 1100, 400), bar, room)).toEqual({ left: 182, top: 228 });
  });

  it("is at the bottom in the middle for shapes with no box", () => {
    expect(placeBar(undefined, bar, room)).toEqual({ left: 95, top: 650 });
  });

  it("starts at the left and the top of a room that is smaller than the bar", () => {
    expect(placeBar(edges(0, 0, 90, 90), bar, edges(8, 8, 90, 40))).toEqual({ left: 8, top: 8 });
  });
});
