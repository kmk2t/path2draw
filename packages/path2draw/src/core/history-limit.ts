/** `limit`, the number of steps that undo can take back, or an error if it is none */
export function checkedHistoryLimit(limit = 200): number {
  if (typeof limit !== "number") {
    throw new TypeError("historyLimit: pass an integer of 0 or more");
  }
  if (!Number.isInteger(limit) || limit < 0) {
    throw new RangeError("historyLimit: pass an integer of 0 or more");
  }
  return limit;
}
