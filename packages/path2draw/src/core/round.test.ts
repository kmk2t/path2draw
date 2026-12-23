import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatNumber } from "./commands.ts";
import { roundTo } from "./round.ts";

const DECIMALS = Array.from({ length: 21 }, (_, i) => i);

const withToFixed = (n: number, decimals: number): number => Number(n.toFixed(decimals));

const differences = (n: number): string[] =>
  DECIMALS.filter((decimals) => !Object.is(roundTo(n, decimals), withToFixed(n, decimals))).map(
    (decimals) => `${n} with ${decimals}`,
  );

const stepped = (n: number, steps: number): number => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, n);
  view.setBigUint64(0, view.getBigUint64(0) + BigInt(steps));
  return view.getFloat64(0);
};

const EDGES = [
  0,
  -0,
  0.5,
  -0.5,
  1.5,
  2.5,
  -2.5,
  0.005,
  -0.005,
  0.015,
  1.005,
  -1.005,
  2.675,
  8.575,
  -0.001,
  -0.4,
  1e-7,
  -1e-7,
  5e-324,
  -5e-324,
  123456.785,
  2 ** 40,
  2 ** 40 - 0.5,
  -(2 ** 40) + 0.5,
  2 ** 40 / 100,
  2 ** 53 + 2,
  1e16,
  -1e16,
  1e21,
  -1e21,
  Number.MAX_VALUE,
  0.1234567890123456,
  1234567.8901234567,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  Number.NaN,
];

describe("roundTo", () => {
  it("gives what Number(n.toFixed(decimals)) gives at the edges", () => {
    expect(EDGES.flatMap(differences)).toEqual([]);
  });

  it("gives the same for any number", () => {
    const any = fc.oneof(
      fc.double(),
      fc.double({ min: -1e4, max: 1e4, noNaN: true }),
      fc.integer({ min: -1e9, max: 1e9 }).map((v) => v / 1000),
    );
    fc.assert(
      fc.property(any, (n) => differences(n).length === 0),
      { numRuns: 5000 },
    );
  });

  it("gives the same at and around a tie", () => {
    const near = fc.oneof(
      fc.integer({ min: -4, max: 4 }).map((steps) => (n: number) => stepped(n, steps)),
      fc
        .constantFrom(-2e-3, -1e-3, -9e-4, 9e-4, 1e-3, 2e-3)
        .map((off) => (n: number, scale: number) => n + off / scale),
    );
    fc.assert(
      fc.property(
        fc.oneof(fc.integer({ min: -1000, max: 1000 }), fc.maxSafeInteger()),
        fc.constantFrom(...DECIMALS),
        near,
        (k, decimals, move) => {
          const scale = 10 ** decimals;
          const n = move((k + 0.5) / scale, scale);
          return Object.is(roundTo(n, decimals), withToFixed(n, decimals));
        },
      ),
      { numRuns: 20000 },
    );
  });

  it("keeps the text of formatNumber", () => {
    const text = (n: number, decimals: number): string => {
      const r = withToFixed(n, decimals);
      return r === 0 ? "0" : String(r);
    };
    for (const n of EDGES) {
      for (const decimals of DECIMALS) {
        expect(formatNumber(n, decimals)).toBe(text(n, decimals));
      }
    }
  });
});
