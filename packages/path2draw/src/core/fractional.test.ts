import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { compareZ, isValidZ, zBetween } from "./fractional.ts";

describe("zBetween", () => {
  it("can be created from the two ends", () => {
    expect(isValidZ(zBetween(null, null))).toBe(true);
  });
  it("falls between a and b, including when a sits right before b with no gap", () => {
    const b = "1";
    const z = zBetween("0V", b);
    expect("0V" < z && z < b).toBe(true);
    const z2 = zBetween(null, "1");
    expect(z2 < "1").toBe(true);
  });
  it("a >= b or an invalid z throws", () => {
    expect(() => zBetween("b", "a")).toThrow();
    expect(() => zBetween("a", "a")).toThrow();
    expect(() => zBetween("a0", null)).toThrow();
  });
  it("wherever and however many times it inserts, the order is kept and z stays valid", () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { minLength: 1, maxLength: 60 }), (picks) => {
        const list: string[] = [];
        for (const p of picks) {
          const i = p % (list.length + 1); // insert at 0..length
          const z = zBetween(list[i - 1] ?? null, list[i] ?? null);
          expect(isValidZ(z)).toBe(true);
          list.splice(i, 0, z);
        }
        expect(list).toEqual([...list].sort());
        expect(new Set(list).size).toBe(list.length);
      }),
    );
  });
});

describe("compareZ", () => {
  it("equal z is decided by id", () => {
    expect(compareZ({ z: "a", id: "x" }, { z: "a", id: "y" })).toBe(-1);
    expect(compareZ({ z: "b", id: "x" }, { z: "a", id: "y" })).toBe(1);
    expect(compareZ({ z: "a", id: "x" }, { z: "a", id: "x" })).toBe(0);
  });
});
