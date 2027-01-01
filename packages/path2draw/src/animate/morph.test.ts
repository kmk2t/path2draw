import fc from "fast-check";
import { describe, expect, it } from "vitest";
// colocation-ignore: an arc as curves, to measure it
import { arcToCubics } from "../core/bezier.ts";
// colocation-ignore: the box around the form that the numbers give
import { commandsBounds } from "../core/bounds.ts";
// colocation-ignore: reads the path data of a form
import { parsePathData } from "../core/parse.ts";
import type { PathShape } from "../core/types.ts";
import type { MorphInPlace } from "./look.ts";
import { formToPathData, morphBetween, morphedShape, morphOf } from "./morph.ts";

const SQUARE = "M10 10H90V90H10Z";
const SQUARE_THE_OTHER_WAY = "M10 10V90H90V10Z";
const CIRCLE = "M98 50A48 48 0 0 1 2 50A48 48 0 0 1 98 50Z";
const RING = `${CIRCLE}M74 50A24 24 0 0 0 26 50A24 24 0 0 0 74 50Z`;
const STAR = "M50 2L61 35L96 35L68 56L78 90L50 69L22 90L32 56L4 35L39 35Z";
const HEART = "M50 90C10 60 0 40 8 22C18 2 42 6 50 26C58 6 82 2 92 22C100 40 90 60 50 90Z";
const WAVE = "M5 50C20 10 35 10 50 50C65 90 80 90 95 50";
const ZIGZAG = "M5 80L30 20L55 80L80 20L95 60";
const CROSS = "M10 10L90 90M90 10L10 90";

type Point = [x: number, y: number];
type Seven = [number, number, number, number, number, number, number];

/** Points along each line of the path data, close enough to measure its area and how long it is. */
function pointsOf(d: string): Point[][] {
  const lines: Point[][] = [];
  let [x, y] = [0, 0];
  for (const [type, ...numbers] of parsePathData(d).commands as unknown as [
    string,
    ...number[],
  ][]) {
    const line = lines.at(-1) as Point[];
    if (type === "Z") line.push([...(line[0] as Point)]);
    else if (type === "M") lines.push([[numbers[0] as number, numbers[1] as number]]);
    else if (type === "L") line.push(numbers as Point);
    else if (type === "A") {
      const [rx, ry, rotation, large, sweep, toX, toY] = numbers as Seven;
      for (const cubic of arcToCubics(x, y, rx, ry, rotation, large, sweep, toX, toY)) {
        line.push(cubic.slice(-2) as unknown as Point);
      }
    } else {
      const [x1, y1, x2, y2, x3, y3] = numbers as [number, number, number, number, number, number];
      for (let i = 1; i <= 20; i++) {
        const [t, u] = [i / 20, 1 - i / 20];
        const at = (a: number, b: number, c: number, e: number) =>
          u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * e;
        line.push([at(x, x1, x2, x3), at(y, y1, y2, y3)]);
      }
    }
    [x, y] = (lines.at(-1) as Point[]).at(-1) as Point;
  }
  return lines;
}

const lengthOf = (d: string) =>
  pointsOf(d)
    .flatMap((line) =>
      line.slice(1).map(([x, y], i) => {
        const [fromX, fromY] = line[i] as Point;
        return Math.hypot(x - fromX, y - fromY);
      }),
    )
    .reduce((sum, length) => sum + length, 0);

const areaOf = (d: string) =>
  pointsOf(d)
    .flatMap((line) =>
      line.map(([x, y], i) => {
        const [nextX, nextY] = line[(i + 1) % line.length] as Point;
        return (x * nextY - nextX * y) / 2;
      }),
    )
    .reduce((sum, area) => sum + area, 0);

const boxOf = (d: string) => {
  const { x = 0, y = 0, width = 0, height = 0 } = commandsBounds(parsePathData(d).commands) ?? {};
  return [x, y, x + width, y + height];
};

function formsOf(from: string, to: string, filled = true) {
  const morph = morphBetween(from, to, filled);
  if (!morph) throw new Error("no morph");
  const at = (share: number) =>
    formToPathData(
      morph.from.map((number, i) => number + ((morph.to[i] as number) - number) * share),
      morph.lines,
    );
  return { ...morph, at };
}

function expectSameForm(d: string, wanted: string, times = 1) {
  boxOf(wanted).forEach((side, i) => {
    expect(boxOf(d)[i]).toBeCloseTo(side, 1);
  });
  expect(lengthOf(d) / (lengthOf(wanted) * times)).toBeCloseTo(1, 1);
}

describe("the two forms of a morph", () => {
  it.each([
    ["a circle to a star", CIRCLE, STAR],
    ["a square to a heart", SQUARE, HEART],
    ["a star to a heart", STAR, HEART],
    ["a wave to a zigzag", WAVE, ZIGZAG],
    ["a cross to a zigzag", CROSS, ZIGZAG],
    ["a ring to a star", RING, STAR],
    ["a star to a ring", STAR, RING],
  ])("look as the shape and as the end, and are built alike: %s", (_, from, to) => {
    const { from: start, to: end, at, lines } = formsOf(from, to);
    expect(start).toHaveLength(end.length);
    expect(start).toHaveLength(lines.reduce((sum, { curves }) => sum + 2 + 6 * curves, 0));
    expectSameForm(at(0), from);
    expectSameForm(at(1), to);
    expect(at(0).replace(/[^MCZ]/g, "")).toBe(at(1).replace(/[^MCZ]/g, ""));
  });

  it("have a curve end at every corner of both", () => {
    const { at } = formsOf(SQUARE, STAR);
    const corners = (d: string) =>
      (parsePathData(d).commands as unknown as [string, ...number[]][]).flatMap(
        ([type, ...numbers]) => (type === "Z" ? [] : [numbers.slice(-2).join(" ")]),
      );
    for (const corner of corners("M10 10L90 10L90 90L10 90")) {
      expect(corners(at(0))).toContain(corner);
    }
    for (const corner of corners(STAR)) expect(corners(at(1))).toContain(corner);
  });

  it("go together from the closest start, so that a form does not turn on its way", () => {
    for (const same of [SQUARE, SQUARE_THE_OTHER_WAY, "M90 90H10V10H90Z"]) {
      const { at } = formsOf(SQUARE, same);
      expect(Math.abs(areaOf(at(0.5)))).toBeCloseTo(6400, 0);
    }
    const backwards = formsOf("M0 0L50 10L100 0", "M100 0L50 10L0 0");
    expect(boxOf(backwards.at(0.5))).toEqual([0, 0, 100, 10]);
  });

  it("keep a hole a hole when the other form goes the other way around", () => {
    const smaller = "M30 30V70H70V30ZM40 40H60V60H40Z";
    const { at } = formsOf("M10 10H90V90H10ZM30 30V70H70V30Z", smaller);
    for (const share of [0, 0.5, 1]) {
      const [outer, hole] = at(share).match(/M[^M]*/g) as [string, string];
      expect(Math.sign(areaOf(outer))).toBe(1);
      expect(Math.sign(areaOf(hole))).toBe(-1);
    }
  });

  it("shrink a line that has no other to a point in its middle, and grow one from it", () => {
    const [, hole] = formsOf(RING, STAR)
      .at(1)
      .match(/M[^M]*/g) as [string, string];
    const [left, top, right, bottom] = boxOf(hole) as [number, number, number, number];
    expect([right - left, bottom - top]).toEqual([0, 0]);
    expect(left).toBeCloseTo(50, 0);
    expect(top).toBeCloseTo(50, 0);
    expect(formsOf(STAR, RING).lines).toHaveLength(2);
  });

  it("close an open line that turns into a closed one by going back on it, without a fill", () => {
    const line = formsOf(WAVE, CIRCLE, false);
    expect(line.lines.map(({ closed }) => closed)).toEqual([true]);
    expectSameForm(line.at(0), WAVE, 2);
    expectSameForm(line.at(1), CIRCLE);
    expect(areaOf(line.at(0))).toBeCloseTo(0, 3);

    const filled = formsOf("M10 10H90V90", CIRCLE);
    expect(filled.lines.map(({ closed }) => closed)).toEqual([false]);
    expect(areaOf(filled.at(0))).toBeCloseTo(3200, 0);
    expectSameForm(filled.at(1), CIRCLE);
  });

  it("are as they were for lines of very many short curves, and for dots", () => {
    const lineOf = (step: number) =>
      `M0 0${Array.from({ length: 2000 }, (_, i) => `L${i / 10} ${Math.sin(i * step) * 9}`).join("")}`;
    const { at } = formsOf(lineOf(0.1), lineOf(0.13));
    expectSameForm(at(0), lineOf(0.1));
    expectSameForm(at(1), lineOf(0.13));
    expect(boxOf(formsOf("M5 5L5 5", "M10 10H20V20Z").at(0))).toEqual([5, 5, 5, 5]);
    expect(boxOf(formsOf("M5 5L5 5Z", SQUARE).at(1))).toEqual([10, 10, 90, 90]);
  });

  it("are not there without a line in both", () => {
    for (const nothing of ["", "M5 5", "M5 5Z"]) {
      expect(morphBetween(nothing, SQUARE, true)).toBeUndefined();
      expect(morphBetween(SQUARE, nothing, true)).toBeUndefined();
    }
  });

  it("are finite, built alike and in the box of the shape and of the end, for any two", () => {
    const number = fc.integer({ min: -50, max: 50 });
    const command = fc.oneof(
      fc.tuple(fc.constant("L"), number, number),
      fc.tuple(fc.constant("Q"), number, number, number, number),
      fc.tuple(fc.constant("C"), number, number, number, number, number, number),
    );
    const line = fc
      .tuple(number, number, fc.array(command, { minLength: 1, maxLength: 5 }), fc.boolean())
      .map(([x, y, commands, closed]) => {
        const rest = commands.map(([type, ...numbers]) => type + numbers.join(" ")).join("");
        return `M${x} ${y}${rest}${closed ? "Z" : ""}`;
      });
    const path = fc.array(line, { minLength: 1, maxLength: 3 }).map((lines) => lines.join(""));
    fc.assert(
      fc.property(path, path, fc.boolean(), (from, to, filled) => {
        const morph = formsOf(from, to, filled);
        expect(morph.from).toHaveLength(morph.to.length);
        expect([...morph.from, ...morph.to].every(Number.isFinite)).toBe(true);
        for (const [share, wanted] of [
          [0, from],
          [1, to],
        ] as const) {
          // A line that shrinks to a point is in the middle of a line of the other form
          const box = boxOf(morph.at(share));
          const grown = boxOf(`${wanted}${share ? from : to}`);
          expect(box[0]).toBeGreaterThanOrEqual((grown[0] as number) - 0.01);
          expect(box[3]).toBeLessThanOrEqual((grown[3] as number) + 0.01);
          boxOf(wanted).forEach((side, i) => {
            const isOut =
              i < 2 ? (box[i] as number) <= side + 0.01 : (box[i] as number) >= side - 0.01;
            expect(isOut).toBe(true);
          });
        }
      }),
    );
  });
});

describe("a shape with a morph", () => {
  const shape: PathShape = {
    type: "path",
    id: "a",
    z: "V",
    d: SQUARE,
    style: { fillStyle: "#f00" },
    motion: { type: "morph", d: STAR, duration: 1 },
  };
  const aMorph = { type: "morph", d: STAR, duration: 1 } as const;

  it("is itself at the start, has the path data of the motion at the end, and a form between", () => {
    expect(morphedShape(shape, 0)).toBe(shape);
    expect(morphedShape(shape, 1)).toEqual({ ...shape, d: STAR });
    const half = morphedShape(shape, 0.5) as PathShape;
    expect(half.d).not.toBe(SQUARE);
    expect({ ...half, d: SQUARE }).toEqual(shape);
  });

  it("changes its colors, its line and its opacity with the style of another shape", () => {
    const styleAt = (style: PathShape["style"], other: PathShape["style"], share: number) =>
      morphedShape({ ...shape, style, motion: { ...aMorph, style: other } as MorphInPlace }, share)
        .style;
    const line = { strokeStyle: "#000", lineWidth: 2, lineCap: "round" } as const;
    const other = { strokeStyle: "rgb(200 100 50 / 50%)", lineWidth: 6, globalAlpha: 0.5 };
    expect(styleAt(line, other, 0.5)).toEqual({
      strokeStyle: "rgba(100,50,25,0.625)",
      lineWidth: 4,
      lineCap: "round",
      globalAlpha: 1,
    });
    expect(styleAt(line, other, 1)).toMatchObject({
      strokeStyle: "rgba(200,100,50,0.25)",
      lineWidth: 6,
    });
  });

  it("shows a fill that one form has little by little, and grows a line from no width", () => {
    const filled = { fillStyle: "#f00" };
    const line = { strokeStyle: "#00f", lineWidth: 4 };
    const at = (style: object, other: object, share: number) =>
      morphedShape({ ...shape, style, motion: { ...aMorph, style: other } as MorphInPlace }, share)
        .style;
    expect(at(filled, line, 0.25)).toEqual({
      fillStyle: "rgba(255,0,0,0.75)",
      strokeStyle: "rgba(0,0,255,1)",
      lineWidth: 1,
      globalAlpha: 1,
    });
    expect(at(line, filled, 0.25)).toEqual({
      fillStyle: "rgba(255,0,0,0.25)",
      strokeStyle: "rgba(0,0,255,1)",
      lineWidth: 3,
      globalAlpha: 1,
    });
    expect(at(line, filled, 1)).not.toHaveProperty("strokeStyle");
  });

  it("is worked out once for a shape", () => {
    expect(morphOf(shape)).toBe(morphOf(shape));
  });

  it("is left alone with another motion, and without one", () => {
    const { motion: _motion, ...still } = shape;
    const blinking: PathShape = { ...still, motion: { type: "blink", duration: 1 } };
    for (const other of [still, blinking]) {
      expect(morphOf(other)).toBeUndefined();
      expect(morphedShape(other, 0.5)).toBe(other);
    }
  });
});
