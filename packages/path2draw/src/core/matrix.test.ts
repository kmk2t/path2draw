import { describe, expect, it } from "vitest";
import {
  applyToPoint,
  determinant,
  fromDOMMatrix2DInit,
  IDENTITY,
  type Matrix,
  multiply,
  toDOMMatrix,
} from "./matrix.ts";

describe("fromDOMMatrix2DInit", () => {
  it("defaults to the identity matrix", () => {
    expect(fromDOMMatrix2DInit()).toEqual(IDENTITY);
    expect(fromDOMMatrix2DInit({ e: 5 })).toEqual([1, 0, 0, 1, 5, 0]);
  });

  it("treats the a..f and m11..m42 aliases the same", () => {
    expect(fromDOMMatrix2DInit({ m11: 2, m12: 3, m21: 4, m22: 5, m41: 6, m42: 7 })).toEqual([
      2, 3, 4, 5, 6, 7,
    ]);
    expect(fromDOMMatrix2DInit({ a: 2, m11: 2 })).toEqual([2, 0, 0, 1, 0, 0]);
  });

  it("throws TypeError if the aliases disagree", () => {
    expect(() => fromDOMMatrix2DInit({ a: 1, m11: 2 })).toThrow(TypeError);
  });
});

describe("multiply", () => {
  it("the identity matrix changes nothing", () => {
    const m: Matrix = [2, 1, -1, 3, 10, 20];
    expect(multiply(IDENTITY, m)).toEqual(m);
    expect(multiply(m, IDENTITY)).toEqual(m);
  });

  it("same direction as DOMMatrix.multiply (the right-hand matrix is applied to the point first)", () => {
    const translate: Matrix = [1, 0, 0, 1, 10, 0];
    const scale: Matrix = [2, 0, 0, 2, 0, 0];
    // translate × scale: the point is scaled first, then translated
    expect(applyToPoint(multiply(translate, scale), 1, 1)).toEqual([12, 2]);
    expect(applyToPoint(multiply(scale, translate), 1, 1)).toEqual([22, 2]);
  });

  it("associativity", () => {
    const a: Matrix = [1, 2, 3, 4, 5, 6];
    const b: Matrix = [0, 1, -1, 0, 2, 3];
    const c: Matrix = [2, 0, 0, 0.5, -1, 1];
    expect(multiply(multiply(a, b), c)).toEqual(multiply(a, multiply(b, c)));
  });
});

describe("determinant", () => {
  it("a mirror is negative", () => {
    expect(determinant([-1, 0, 0, 1, 0, 0])).toBe(-1);
    expect(determinant(IDENTITY)).toBe(1);
  });
});

describe("toDOMMatrix", () => {
  it("passes 6 elements to the injected constructor", () => {
    class Fake {
      init: number[];
      constructor(init: number[]) {
        this.init = init;
      }
    }
    expect(toDOMMatrix([1, 2, 3, 4, 5, 6], Fake).init).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("requires a constructor in environments without DOMMatrix", () => {
    expect(() => toDOMMatrix(IDENTITY, undefined)).toThrow(TypeError);
  });
});
