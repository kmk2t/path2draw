import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import { draw } from "./attach.ts";

const FEW = 1000;
const MANY = 3000;

function squares(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const x = (i % 60) * 13;
    const y = Math.floor(i / 60) * 11;
    return { id: `s${i}`, d: `M${x} ${y}h8v8h-8Z`, style: { fillStyle: "#234" } };
  });
}

function msToAdd(count: number): number {
  const items = squares(count);
  const drawing = draw(fakeCanvas());
  const start = performance.now();
  drawing.update(items);
  const ms = performance.now() - start;
  expect(drawing.shapes).toHaveLength(count);
  drawing.destroy();
  return ms;
}

function msToMoveEach(count: number): number {
  const drawing = draw(fakeCanvas());
  const ids = drawing.update(squares(count));
  const moved = ids.map((id) => ({ id, transform: [1, 0, 0, 1, 5, 6] as const }));
  const start = performance.now();
  drawing.update(moved);
  const ms = performance.now() - start;
  expect(drawing.getByIds([ids[count - 1] as string])[0]?.transform).toEqual([1, 0, 0, 1, 5, 6]);
  drawing.destroy();
  return ms;
}

function growthOf(msFor: (count: number) => number, limit: number): number {
  const ROUNDS = 3;
  msFor(FEW);
  let few = Infinity;
  let many = Infinity;
  for (let round = 0; round < ROUNDS && !(many / few < limit); round++) {
    few = Math.min(few, msFor(FEW), msFor(FEW));
    many = Math.min(many, msFor(MANY));
  }
  console.info(
    `${FEW} shapes: ${few.toFixed(1)}ms, ${MANY} shapes: ${many.toFixed(1)}ms, ${(many / few).toFixed(1)} times`,
  );
  return many / few;
}

afterEach(() => vi.unstubAllGlobals());

describe("drawing.update with many shapes", () => {
  it.each([
    { what: "adding", msFor: msToAdd, limit: 10 },
    { what: "moving", msFor: msToMoveEach, limit: 5 },
  ])("$what three times the shapes takes less than $limit times as long", ({ msFor, limit }) => {
    expect(growthOf(msFor, limit)).toBeLessThan(limit);
  });
});
