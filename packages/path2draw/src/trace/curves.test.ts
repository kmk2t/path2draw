import { describe, expect, it } from "vitest";
import type { Writable } from "../core/bezier.ts";
import { outlineCommands } from "./curves.ts";

const TOLERANCE = 0.5;

/** The points of a square as they are found between pixels: half a pixel from each corner */
function square(size: number) {
  const along = Array.from({ length: size }, (_, i) => i + 0.5);
  return [
    ...along.map((x) => ({ x, y: 0 })),
    ...along.map((y) => ({ x: size, y })),
    ...along.map((x) => ({ x: size - x, y: size })),
    ...along.map((y) => ({ x: 0, y: size - y })),
  ];
}

function circle(r: number) {
  const count = Math.round(r * 7);
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 2 * Math.PI;
    return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
  });
}

/** Where a command ends */
const endOf = (command: Writable) => {
  const [x = Number.NaN, y = Number.NaN] = command.slice(-2) as number[];
  return { x, y };
};

describe("outlineCommands", () => {
  it("makes four lines of a square, up to its very corners", () => {
    const commands = outlineCommands(square(30), TOLERANCE);
    expect(commands.map(([type]) => type).join("")).toBe("MLLLLZ");
    const corners = commands.slice(1, 5).map((command) => {
      const { x, y } = endOf(command);
      return [Math.round(x), Math.round(y)];
    });
    expect(corners).toEqual(
      expect.arrayContaining([
        [0, 0],
        [30, 0],
        [30, 30],
        [0, 30],
      ]),
    );
  });

  it("makes a few curves of a circle, all on it", () => {
    const commands = outlineCommands(circle(50), TOLERANCE);
    const curves = commands.filter(([type]) => type === "C");
    expect(curves).toHaveLength(commands.length - 2);
    expect(curves.length).toBeLessThanOrEqual(12);
    for (const curve of curves) {
      const { x, y } = endOf(curve);
      expect(Math.abs(Math.hypot(x, y) - 50)).toBeLessThan(TOLERANCE);
    }
  });

  it("closes an outline of a few points", () => {
    const commands = outlineCommands(square(1), TOLERANCE);
    expect([commands[0]?.[0], commands.at(-1)?.[0]]).toEqual(["M", "Z"]);
  });
});
