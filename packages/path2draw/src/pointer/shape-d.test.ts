import { describe, expect, it } from "vitest";
import type { PathShape, StrokeShape } from "../../testing/fake-store.ts";
import { shapeGeometry, shapePathData } from "./shape-d.ts";

function countingPath(d: string): { shape: PathShape; reads: () => number } {
  let reads = 0;
  const shape = {
    type: "path",
    id: "a",
    z: "a",
    style: { strokeStyle: "#000" },
    get d() {
      reads++;
      return d;
    },
  } as PathShape;
  return { shape, reads: () => reads };
}

describe("shapeGeometry", () => {
  it("gives the path data and the bounds of a path, with its transform", () => {
    const shape: PathShape = {
      type: "path",
      id: "a",
      z: "a",
      style: {},
      d: "M0 0L10 20",
      transform: [1, 0, 0, 1, 5, 5],
    };
    expect(shapeGeometry(shape)).toEqual({
      d: "M5 5L15 25",
      bounds: { x: 5, y: 5, width: 10, height: 20 },
    });
    expect(shapePathData(shape)).toBe("M5 5L15 25");
  });

  it("works the geometry of a shape out once, however often it is asked for", () => {
    const { shape, reads } = countingPath("M0 0C10 0 10 10 20 10");
    const first = shapeGeometry(shape);
    expect(shapeGeometry(shape)).toEqual(first);
    expect(shapePathData(shape)).toBe(first?.d);
    expect(reads()).toBe(1);
  });

  it("works it out again for a changed shape, which is a new object", () => {
    const stroke: StrokeShape = {
      type: "stroke",
      id: "s",
      z: "a",
      style: {},
      points: [0, 0, 10, 0],
    };
    const longer: StrokeShape = { ...stroke, points: [...stroke.points, 20, 10] };
    expect(shapeGeometry(longer)?.bounds).not.toEqual(shapeGeometry(stroke)?.bounds);
  });
});
