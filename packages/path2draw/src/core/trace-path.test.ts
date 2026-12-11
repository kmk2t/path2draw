import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type PathTarget, tracePath } from "./trace-path.ts";

type Call = [string, ...number[]];

function recorder(): { calls: Call[]; target: PathTarget } {
  const calls: Call[] = [];
  const rec =
    (name: string) =>
    (...a: number[]) => {
      calls.push([name, ...a]);
    };
  return {
    calls,
    target: {
      moveTo: rec("moveTo"),
      lineTo: rec("lineTo"),
      quadraticCurveTo: rec("quadraticCurveTo"),
      bezierCurveTo: rec("bezierCurveTo"),
      closePath: rec("closePath"),
    },
  };
}

const trace = (d: string): Call[] => {
  const { calls, target } = recorder();
  tracePath(target, d);
  return calls;
};

describe("tracePath: M L Q C Z", () => {
  it("the same numbers flow to the corresponding methods (no rounding)", () => {
    expect(trace("M1.23456 2 L3 4.5 Q5 6 7 8 C9 10 11 12 13 14 Z")).toEqual([
      ["moveTo", 1.23456, 2],
      ["lineTo", 3, 4.5],
      ["quadraticCurveTo", 5, 6, 7, 8],
      ["bezierCurveTo", 9, 10, 11, 12, 13, 14],
      ["closePath"],
    ]);
  });

  it("relative commands, H, and V also flow as absolute coordinates", () => {
    expect(trace("m1 1 h2 v3 z")).toEqual([
      ["moveTo", 1, 1],
      ["lineTo", 3, 1],
      ["lineTo", 3, 4],
      ["closePath"],
    ]);
  });

  it("a grammar error draws what came before", () => {
    expect(trace("M0 0 L10 10 L20")).toEqual([
      ["moveTo", 0, 0],
      ["lineTo", 10, 10],
    ]);
    expect(trace("")).toEqual([]);
  });
});

describe("tracePath: A", () => {
  it("radius 0 is a line, and identical start and end points draw nothing", () => {
    expect(trace("M0 0 A0 5 0 0 1 10 0")).toEqual([
      ["moveTo", 0, 0],
      ["lineTo", 10, 0],
    ]);
    expect(trace("M5 5 A3 3 0 0 1 5 5")).toEqual([["moveTo", 5, 5]]);
  });

  it("a semicircle is 2 and a full circle is 4 cubic Béziers (one per 90° or less)", () => {
    const n = (d: string) => trace(d).filter((c) => c[0] === "bezierCurveTo").length;
    expect(n("M0 0 A5 5 0 0 1 10 0")).toBe(2);
    expect(n("M10 5 A5 5 0 1 1 0 5 A5 5 0 1 1 10 5")).toBe(4);
  });

  it("a radius that is too small is scaled up to a semicircle", () => {
    const calls = trace("M0 0 A1 1 0 0 1 10 0");
    expect(calls.filter((c) => c[0] === "bezierCurveTo").length).toBe(2);
    expect(calls[calls.length - 1]?.slice(-2)).toEqual([10, 0]);
  });
});

describe("tracePath: arcs whose endpoints are almost the same", () => {
  it("regression: if the difference is so small that the computation collapses (2.3e-161), the end point is not dropped (fast-check seed 1651905698)", () => {
    const calls = trace("M0 0A0.01 0.13459516331877222 0 0 0 2.335489249313043e-161 0");
    const last = calls[calls.length - 1] as Call;
    expect(["bezierCurveTo", "lineTo"]).toContain(last[0]);
    expect(last.at(-2)).toBe(2.335489249313043e-161);
    expect(last.at(-1)).toBe(0);
  });
});

describe("tracePath: property", () => {
  const num = fc.double({ min: -1000, max: 1000, noNaN: true });
  const flag = fc.constantFrom<0 | 1>(0, 1);
  const cmd = fc.oneof(
    fc.tuple(fc.constant("M"), num, num),
    fc.tuple(fc.constant("L"), num, num),
    fc.tuple(fc.constant("Q"), num, num, num, num),
    fc.tuple(fc.constant("C"), num, num, num, num, num, num),
    fc.tuple(fc.constant("Z")),
    fc.tuple(
      fc.constant("A"),
      fc.double({ min: 0, max: 500, noNaN: true }),
      fc.double({ min: 0, max: 500, noNaN: true }),
      fc.double({ min: -360, max: 360, noNaN: true }),
      flag,
      flag,
      num,
      num,
    ),
  );
  const toD = (cmds: readonly (readonly (string | number)[])[]) =>
    cmds.map((c) => `${c[0]}${c.slice(1).join(" ")}`).join(" ");

  it("no exception for arbitrary command lists. The end point of A matches the end point of the last bezierCurveTo", () => {
    fc.assert(
      fc.property(fc.array(cmd, { maxLength: 12 }), (cmds) => {
        expect(() => trace(toD(cmds))).not.toThrow();
      }),
    );
    fc.assert(
      fc.property(
        fc.tuple(num, num),
        fc.tuple(
          fc.double({ min: 0.01, max: 500, noNaN: true }),
          fc.double({ min: 0.01, max: 500, noNaN: true }),
          fc.double({ min: -360, max: 360, noNaN: true }),
          flag,
          flag,
          num,
          num,
        ),
        ([x, y], [rx, ry, rot, large, sweep, ex, ey]) => {
          fc.pre(x !== ex || y !== ey);
          const calls = trace(`M${x} ${y}A${rx} ${ry} ${rot} ${large} ${sweep} ${ex} ${ey}`);
          const last = calls[calls.length - 1] as Call;
          // a pair of points whose difference is so small that the computation collapses becomes a line (the end point is the same)
          expect(["bezierCurveTo", "lineTo"]).toContain(last[0]);
          expect(Math.abs((last.at(-2) as number) - ex)).toBeLessThan(1e-9);
          expect(Math.abs((last.at(-1) as number) - ey)).toBeLessThan(1e-9);
        },
      ),
    );
  });
});
