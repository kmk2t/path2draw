import { describe, expect, it } from "vitest";
import { topZ } from "./top-z.ts";

type Scene = Parameters<typeof topZ>[0];

const empty: Scene = { schema: 1, width: 10, height: 10, shapes: {} };

describe("topZ", () => {
  it("returns a z for an empty Scene and for above the topmost shape", () => {
    const first = topZ(empty);
    const scene: Scene = {
      ...empty,
      shapes: { a: { type: "path", id: "a", z: first, d: "M0 0", style: {} } },
    };
    expect(topZ(scene) > first).toBe(true);
  });
});
