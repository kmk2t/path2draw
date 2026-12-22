import { describe, expect, it } from "vitest";
import { drawnBox } from "./drawn.ts";

const LINE = { id: "a", z: "a", d: "M0 0L10 10", style: { strokeStyle: "#111" } };

describe("drawnBox", () => {
  it("works out the box again only for another list of shapes", () => {
    const shapes = [LINE];
    const box = drawnBox(shapes);
    expect(drawnBox(shapes)).toBe(box);
    const moved = drawnBox([{ ...LINE, d: "M0 0L20 20" }]);
    expect(moved.width).toBeGreaterThan(box.width);
  });
});
