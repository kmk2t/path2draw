// Fractional index for ordering. Characters are 0-9A-Za-z (ASCII order).
// Compared as a sequence of digits "after the decimal point only" (lexicographic string order = sort order). No trailing '0'.

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;

export const Z_PATTERN: RegExp = /^[0-9A-Za-z]*[1-9A-Za-z]$/;

export function isValidZ(z: unknown): z is string {
  return typeof z === "string" && Z_PATTERN.test(z);
}

function digitAt(s: string, i: number): number {
  return DIGITS.indexOf(s.charAt(i));
}

function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while ((a.charAt(n) || "0") === b.charAt(n)) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const da = a ? digitAt(a, 0) : 0;
  const db = b !== null ? digitAt(b, 0) : BASE;
  if (db - da > 1) return DIGITS.charAt(Math.round((da + db) / 2));
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return DIGITS.charAt(da) + midpoint(a.slice(1), null);
}

/** Returns a z such that `a` < result < `b`. `null` is an end (none). Throws unless `a < b`. */
export function zBetween(a: string | null, b: string | null): string {
  if (a !== null && !isValidZ(a)) throw new RangeError(`invalid z: ${a}`);
  if (b !== null && !isValidZ(b)) throw new RangeError(`invalid z: ${b}`);
  if (a !== null && b !== null && a >= b) throw new RangeError(`z requires a < b: ${a} >= ${b}`);
  return midpoint(a ?? "", b);
}

/** Ordering comparison. Equal z (e.g. inserted at the same time) is decided by id. */
export function compareZ(a: { z: string; id: string }, b: { z: string; id: string }): number {
  if (a.z !== b.z) return a.z < b.z ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}
