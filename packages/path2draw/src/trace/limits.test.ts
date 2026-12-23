import { describe, expect, it } from "vitest";
import { withinLimit } from "./limits.ts";

const LONGEST_PATH = 60_000;
const traced = (n: number, length: number) =>
  Array.from({ length: n }, (_, i) => ({
    layer: i % 2,
    size: i + 1,
    d: "M".padEnd(length, "0"),
    style: { fillStyle: i % 2 ? "#fff" : "#000" },
  }));

describe("withinLimit", () => {
  it("joins the smallest of each layer and keeps every path", () => {
    const shapes = withinLimit(traced(100, 10), 20);
    expect(shapes.length).toBeLessThanOrEqual(20);
    expect(shapes.reduce((sum, { d }) => sum + d.length, 0)).toBe(1000);
    expect(shapes.map(({ layer }) => layer)).toEqual(shapes.map(({ layer }) => layer).sort());
  });

  it("leaves the smallest out when the paths are too long to be joined", () => {
    const shapes = withinLimit(traced(100, LONGEST_PATH / 2 + 1), 20);
    expect(shapes.length).toBeGreaterThan(0);
    expect(shapes.length).toBeLessThanOrEqual(20);
    expect(Math.max(...shapes.map(({ size }) => size))).toBe(100);
    for (const { d } of shapes) expect(d.length).toBeLessThanOrEqual(LONGEST_PATH);
  });

  it("gives joined lines the middle one of their widths", () => {
    const lines = [1, 9, 2].map((lineWidth) => ({
      layer: 0,
      size: 1,
      d: "M0 0l1 1",
      style: { strokeStyle: "#000", lineWidth },
    }));
    expect(withinLimit(lines, 1)).toEqual([
      { ...lines[0], d: "M0 0l1 1".repeat(3), style: { strokeStyle: "#000", lineWidth: 2 } },
    ]);
  });
});
