import { describe, expect, it } from "vitest";
import {
  buildBoxPath,
  type Cmd,
  canToggleClosed,
  detectBoxShape,
  moveAnchor,
  moveControl,
  parsePath,
  scalePath,
  serializePath,
  toggleClosedPath,
} from "./path-geometry.ts";

const parsed = (d: string) => parsePath(d) as Cmd[];
const boxOf = (
  kind: "rect" | "roundRect" | "ellipse",
  ...n: [number, number, number, number, number?]
) => serializePath(buildBoxPath(kind, ...n));

describe("parsePath and serializePath", () => {
  it("round-trips the path data PathInfo.d has", () => {
    const d = "M10 20L30 40Q1 2 3 4C1 2 3 4 5 6A5 4 0 0 1 10 20Z";
    expect(serializePath(parsed(d))).toBe(d);
  });

  it("rounds to 2 decimals and writes -0 as 0", () => {
    expect(
      serializePath([
        ["M", 1.005 + 0.0001, -0.001],
        ["L", 2.349, 3],
      ]),
    ).toBe("M1.01 0L2.35 3");
  });

  it("gives null for anything but normalized absolute commands", () => {
    for (const d of ["", "m1 1", "M1", "M1 1H5", "M1 x", "M1 1L2"]) expect(parsePath(d)).toBeNull();
  });
});

describe("detectBoxShape", () => {
  it("tells the three shapes apart, with their box and radius", () => {
    expect(detectBoxShape(parsed("M10 20L110 20L110 70L10 70Z"))).toEqual({
      kind: "rect",
      x: 10,
      y: 20,
      width: 100,
      height: 50,
      radius: 0,
    });
    expect(detectBoxShape(parsed(boxOf("roundRect", 10, 20, 100, 50, 8)))).toEqual({
      kind: "roundRect",
      x: 10,
      y: 20,
      width: 100,
      height: 50,
      radius: 8,
    });
    expect(detectBoxShape(parsed(boxOf("ellipse", 10, 20, 100, 50)))).toEqual({
      kind: "ellipse",
      x: 10,
      y: 20,
      width: 100,
      height: 50,
      radius: 0,
    });
  });

  it("reads the same box in the form a shape tool writes", () => {
    expect(detectBoxShape(parsed("M110 50A50 30 0 0 1 10 50A50 30 0 0 1 110 50Z"))?.kind).toBe(
      "ellipse",
    );
    expect(
      detectBoxShape(
        parsed(
          "M22 20L98 20A12 12 0 0 1 110 32L110 68A12 12 0 0 1 98 80L22 80A12 12 0 0 1 10 68L10 32A12 12 0 0 1 22 20Z",
        ),
      ),
    ).toMatchObject({ kind: "roundRect", x: 10, y: 20, width: 100, height: 60, radius: 12 });
  });

  it("leaves out anything else", () => {
    for (const d of [
      "M0 0L10 10L0 20Z",
      "M0 0L10 0L10 10L0 20Z",
      "M0 0L10 10",
      "M0 0L10 0L10 10L0 10",
      "M110 50A50 30 30 0 1 10 50A50 30 30 0 1 110 50Z",
      "M110 50A50 30 0 0 1 10 50A40 30 0 0 1 110 50Z",
    ]) {
      expect(detectBoxShape(parsed(d))).toBeNull();
    }
  });
});

describe("buildBoxPath", () => {
  it("writes shapes that detectBoxShape reads back, at odd sizes too", () => {
    for (const [w, h, r] of [
      [100, 50, 8],
      [33.33, 77.77, 5.55],
      [1, 1, 0.5],
      [200, 3, 1.5],
    ] as const) {
      const rect = detectBoxShape(parsed(boxOf("rect", 5.5, 6.25, w, h)));
      expect(rect).toMatchObject({ kind: "rect", width: w, height: h });
      const round = detectBoxShape(parsed(boxOf("roundRect", 5.5, 6.25, w, h, r)));
      expect(round).toMatchObject({ kind: "roundRect", x: 5.5, y: 6.25, width: w, height: h });
      expect(round?.radius).toBeCloseTo(r, 2);
      const ellipse = detectBoxShape(parsed(boxOf("ellipse", 5.5, 6.25, w, h)));
      expect(ellipse).toMatchObject({ kind: "ellipse", width: w });
      expect(ellipse?.height).toBeCloseTo(h, 1);
    }
  });

  it("writes a rectangle when the radius is 0", () => {
    expect(boxOf("roundRect", 0, 0, 10, 10, 0)).toBe("M0 0L10 0L10 10L0 10Z");
  });
});

describe("scalePath", () => {
  it("scales the points about the origin, not the origin itself", () => {
    const next = scalePath(parsed("M10 10L20 10Q30 20 40 30C1 2 3 4 5 6Z"), 10, 10, 2, 3);
    expect(serializePath(next)).toBe("M10 10L30 10Q50 40 70 70C-8 -14 -4 -8 0 -2Z");
  });

  it("turns the radii and the rotation of an arc like the canvas does", () => {
    // The same as transformCommands of the core with the matrix [2.5, 0, 0, 0.75, -15, 2.5].
    const d = "M10 10A20 10 30 0 1 40 30L50 50Z";
    expect(serializePath(scalePath(parsed(d), 10, 10, 2.5, 0.75))).toBe(
      "M10 10A45.4 8.26 7.07 0 1 85 25L110 40Z",
    );
  });

  it("keeps an ellipse an ellipse for editTool", () => {
    const next = scalePath(parsed(boxOf("ellipse", 10, 20, 100, 50)), 10, 20, 1.5, 2);
    expect(detectBoxShape(next)).toMatchObject({ kind: "ellipse", width: 150, height: 100 });
  });

  it("turns an arc that collapses into a line", () => {
    const next = scalePath(parsed("M0 0A10 10 0 0 1 20 0Z"), 0, 0, 1, 1e-13);
    expect(next[1]?.[0]).toBe("L");
  });
});

describe("moveAnchor", () => {
  const out = (d: string, index: number, x: number, y: number) =>
    serializePath(moveAnchor(parsed(d), index, x, y) as Cmd[]);

  it("moves one end point of M, L, Q and C and leaves every other digit alone", () => {
    const d = "M0.13 0.27L10.31 20.17Q30 40 50.5 60.5L70 80";
    expect(out(d, 0, 1, 2)).toBe("M1 2L10.31 20.17Q30 40 50.5 60.5L70 80");
    expect(out(d, 1, 11, 21)).toBe("M0.13 0.27L11 21Q30 40 50.5 60.5L70 80");
    expect(out(d, 2, 55, 66)).toBe("M0.13 0.27L10.31 20.17Q30 40 55 66L70 80");
    expect(out("M1 1C2 2 3 3 4 4L9.9 9.9", 1, 7, 8)).toBe("M1 1C2 2 6 7 7 8L9.9 9.9");
  });

  it("carries the control points on the point: the second of a C ending there, the first of the next", () => {
    const d = "M0 0C10 0 20 10 30 10C40 10 50 0 60 0";
    expect(out(d, 1, 35, 15)).toBe("M0 0C10 0 25 15 35 15C45 15 50 0 60 0");
    expect(out(d, 0, 5, 5)).toBe("M5 5C15 5 20 10 30 10C40 10 50 0 60 0");
    expect(out(d, 2, 70, -5)).toBe("M0 0C10 0 20 10 30 10C40 10 60 -5 70 -5");
  });

  it("moves both ends of a closed line that ends where it starts", () => {
    const d = "M0 0C10 0 20 10 30 10C40 10 0 10 0 0Z";
    expect(out(d, 0, 2, 3)).toBe("M2 3C12 3 20 10 30 10C40 10 2 13 2 3Z");
    expect(out(d, 2, 2, 3)).toBe("M2 3C12 3 20 10 30 10C40 10 2 13 2 3Z");
    expect(out("M0 0L5 5L1 1Z", 2, 2, 2)).toBe("M0 0L5 5L2 2Z");
  });

  it("moves an arc end and keeps its radii, and says no to Z", () => {
    expect(out("M0 0A5 4 0 0 1 10 10", 1, 20, 30)).toBe("M0 0A5 4 0 0 1 20 30");
    expect(moveAnchor(parsed("M0 0L5 5Z"), 2, 1, 1)).toBeNull();
    expect(moveAnchor(parsed("M0 0L5 5"), 7, 1, 1)).toBeNull();
  });
});

describe("moveControl", () => {
  const out = (d: string, index: number, control: 1 | 2, x: number, y: number) =>
    serializePath(moveControl(parsed(d), index, control, x, y) as Cmd[]);

  it("changes that control point only, with its anchor and the next curve untouched", () => {
    const d = "M0 0C10 0 20 10 30 10C40 10 50 0 60 0";
    expect(out(d, 1, 1, 11, 1)).toBe("M0 0C11 1 20 10 30 10C40 10 50 0 60 0");
    expect(out(d, 1, 2, 21, 11)).toBe("M0 0C10 0 21 11 30 10C40 10 50 0 60 0");
    expect(out("M0 0Q5 5 10 0", 1, 1, 6, 7)).toBe("M0 0Q6 7 10 0");
  });

  it("sets the radii of an arc, more than 0", () => {
    expect(out("M0 0A5 4 0 0 1 10 10", 1, 1, 8, 9)).toBe("M0 0A8 9 0 0 1 10 10");
    expect(moveControl(parsed("M0 0A5 4 0 0 1 10 10"), 1, 1, 0, 9)).toBeNull();
  });

  it("says no to a command without that control point", () => {
    expect(moveControl(parsed("M0 0L5 5"), 1, 1, 1, 1)).toBeNull();
    expect(moveControl(parsed("M0 0Q5 5 10 0"), 1, 2, 1, 1)).toBeNull();
    expect(moveControl(parsed("M0 0A5 4 0 0 1 10 10"), 1, 2, 1, 1)).toBeNull();
  });
});

describe("canToggleClosed and toggleClosedPath", () => {
  it("opens and closes a line of M L Q C and goes back to the same path", () => {
    for (const d of [
      "M0 0L10 0L10 10",
      "M0 0L10 0L10 10L1 12",
      "M0 0Q5 5 10 0",
      "M0 0C1 1 2 2 3 3",
    ]) {
      const closed = toggleClosedPath(parsed(d)) as Cmd[];
      expect(serializePath(closed)).toBe(`${d}Z`);
      expect(serializePath(toggleClosedPath(closed) as Cmd[])).toBe(d);
    }
  });

  it("leaves out boxes, arcs, many subpaths and a line of one segment", () => {
    for (const d of [
      "M0 0L10 0L10 10L0 10Z",
      boxOf("roundRect", 0, 0, 100, 50, 8),
      boxOf("ellipse", 0, 0, 100, 50),
      "M0 0L10 0M20 20L30 30L40 20",
      "M0 0L10 0",
      "M0 0L10 0Z",
      "M0 0A5 5 0 0 1 10 0L20 20",
    ]) {
      expect(canToggleClosed(parsed(d))).toBe(false);
      expect(toggleClosedPath(parsed(d))).toBeNull();
    }
    expect(canToggleClosed([["M", 0, 0]])).toBe(false);
  });

  it("takes a rectangle whose corner was moved as a plain closed line", () => {
    expect(canToggleClosed(parsed("M0 0L10 0L10 10L1 12Z"))).toBe(true);
  });
});
