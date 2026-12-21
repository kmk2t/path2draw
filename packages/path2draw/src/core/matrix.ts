/** Same shape as `DOMPointInit` (a copy, so as not to depend on the DOM types). */
export interface DOMPointInit {
  x?: number;
  y?: number;
  z?: number;
  w?: number;
}

/** Same shape as `DOMMatrix2DInit` (a copy, so as not to depend on the DOM types). */
export interface DOMMatrix2DInit {
  a?: number;
  b?: number;
  c?: number;
  d?: number;
  e?: number;
  f?: number;
  m11?: number;
  m12?: number;
  m21?: number;
  m22?: number;
  m41?: number;
  m42?: number;
}

/** 2D affine transform. Same order as `a..f` of `DOMMatrix2DInit`: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export const isIdentity = (m: Matrix): boolean => m.every((n, i) => n === IDENTITY[i]);

/** `m1 × m2` (same as `DOMMatrix.multiply`. m2 is applied to a point first). */
export function multiply(m1: Matrix, m2: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function applyToPoint(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function determinant(m: Matrix): number {
  return m[0] * m[3] - m[1] * m[2];
}

export const scaleOf = (m: Matrix): number => Math.sqrt(Math.abs(determinant(m))) || 1;

export function invert([a, b, c, d, e, f]: Matrix): Matrix | null {
  const det = a * d - b * c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/**
 * Turns a `DOMMatrix2DInit` into 6 elements. The aliases `a` to `f` and `m11` to `m42` must agree if both are given
 * (per spec; a mismatch is a TypeError). Omitted elements take the identity matrix's values.
 */
export function fromDOMMatrix2DInit(init: DOMMatrix2DInit = {}): Matrix {
  const pick = (
    name: string,
    alias: string,
    a: number | undefined,
    m: number | undefined,
    def: number,
  ) => {
    if (a !== undefined && m !== undefined && !Object.is(a, m)) {
      throw new TypeError(`${name} and ${alias} disagree`);
    }
    return a ?? m ?? def;
  };
  return [
    pick("a", "m11", init.a, init.m11, 1),
    pick("b", "m12", init.b, init.m12, 0),
    pick("c", "m21", init.c, init.m21, 0),
    pick("d", "m22", init.d, init.m22, 1),
    pick("e", "m41", init.e, init.m41, 0),
    pick("f", "m42", init.f, init.m42, 0),
  ];
}

export interface DOMMatrixConstructorLike<T> {
  new (init: number[]): T;
}

/** Turns 6 elements into a `DOMMatrix`. The implementation can be plugged in (default is `globalThis.DOMMatrix`). */
export function toDOMMatrix<T = unknown>(
  m: Matrix,
  Ctor: DOMMatrixConstructorLike<T> | undefined = (
    globalThis as unknown as { DOMMatrix?: DOMMatrixConstructorLike<T> }
  ).DOMMatrix,
): T {
  if (!Ctor)
    throw new TypeError("DOMMatrix is unavailable in this environment; pass a constructor");
  return new Ctor([...m]);
}
