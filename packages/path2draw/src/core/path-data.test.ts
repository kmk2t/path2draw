import { describe, expect, it } from "vitest";
import { PathData } from "./path-data.ts";

type Bounds = NonNullable<ReturnType<PathData["bounds"]>>;

function arcToCenter(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  rotation: number,
  largeArc: number,
  sweep: number,
  x2: number,
  y2: number,
) {
  const phi = (rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2];
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const lambda = Math.max(1, (x1p * x1p) / (rxIn * rxIn) + (y1p * y1p) / (ryIn * ryIn));
  const [rx, ry] = [rxIn * Math.sqrt(lambda), ryIn * Math.sqrt(lambda)];
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef =
    (den === 0 ? 0 : Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den))) *
    (largeArc === sweep ? -1 : 1);
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const [ux, uy] = [(x1p - cxp) / rx, (y1p - cyp) / ry];
  const [vx, vy] = [(-x1p - cxp) / rx, (-y1p - cyp) / ry];
  let delta = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  return {
    cx: cos * cxp - sin * cyp + (x1 + x2) / 2,
    cy: sin * cxp + cos * cyp + (y1 + y2) / 2,
    rx,
    ry,
    phi,
    theta: Math.atan2(uy, ux),
    delta,
  };
}

const rec = (f: (p: PathData) => void, opts?: ConstructorParameters<typeof PathData>[1]) => {
  const p = new PathData(undefined, opts);
  f(p);
  return p.toString();
};

describe("constructor", () => {
  it("empty", () => {
    expect(new PathData().toString()).toBe("");
    expect(new PathData().commands).toEqual([]);
  });

  it("building from d normalizes it", () => {
    expect(new PathData("m 1 1 h 2 v 2 z").toString()).toBe("M1 1L3 1L3 3Z");
  });

  it("copies from another PathData (independent of the original)", () => {
    const a = new PathData("M0 0L1 1");
    const b = new PathData(a);
    b.lineTo(2, 2);
    expect(a.toString()).toBe("M0 0L1 1");
    expect(b.toString()).toBe("M0 0L1 1L2 2");
  });

  it("the current point is carried over after copying", () => {
    const b = new PathData(new PathData("M5 5L10 10"));
    b.closePath();
    b.lineTo(1, 1);
    expect(b.toString()).toBe("M5 5L10 10ZL1 1");
  });

  it("anything other than d or PathData throws TypeError", () => {
    expect(() => new PathData(5 as unknown as string)).toThrow(TypeError);
  });

  it("on a grammar error, the constructor keeps what came before", () => {
    expect(new PathData("M0 0L1 1 2").toString()).toBe("M0 0L1 1");
    expect(new PathData("M0 0L1 1X2 2L3 3").toString()).toBe("M0 0L1 1");
  });

  it("PathData.parse throws SyntaxError on a grammar error, while the constructor lets it through", () => {
    expect(() => PathData.parse("M0 0L1")).toThrow(SyntaxError);
    expect(() => new PathData("M0 0L1")).not.toThrow();
    expect(PathData.parse("M0 0L1 1").toString()).toBe("M0 0L1 1");
  });
});

describe("output d of each method", () => {
  it("moveTo / lineTo / closePath", () => {
    expect(
      rec((p) => {
        p.moveTo(1, 2);
        p.lineTo(3, 4);
        p.closePath();
      }),
    ).toBe("M1 2L3 4Z");
  });

  it("consecutive moveTo: the last one wins. closePath on an empty path does nothing", () => {
    expect(
      rec((p) => {
        p.closePath();
        p.moveTo(1, 1);
        p.moveTo(2, 2);
      }),
    ).toBe("M2 2");
  });

  it("without a subpath, lineTo is the same as moveTo", () => {
    expect(rec((p) => p.lineTo(5, 6))).toBe("M5 6");
  });

  it("quadraticCurveTo / bezierCurveTo", () => {
    expect(
      rec((p) => {
        p.moveTo(0, 0);
        p.quadraticCurveTo(1, 2, 3, 4);
      }),
    ).toBe("M0 0Q1 2 3 4");
    expect(
      rec((p) => {
        p.moveTo(0, 0);
        p.bezierCurveTo(1, 2, 3, 4, 5, 6);
      }),
    ).toBe("M0 0C1 2 3 4 5 6");
  });

  it("without a subpath, a curve starts from the first control point (spec: ensure a subpath)", () => {
    expect(rec((p) => p.quadraticCurveTo(1, 2, 3, 4))).toBe("M1 2Q1 2 3 4");
    expect(rec((p) => p.bezierCurveTo(1, 2, 3, 4, 5, 6))).toBe("M1 2C1 2 3 4 5 6");
  });

  it("rect", () => {
    expect(rec((p) => p.rect(10, 20, 30, 40))).toBe("M10 20L40 20L40 60L10 60Z");
  });

  it("lineTo after rect continues from (x, y)", () => {
    expect(
      rec((p) => {
        p.rect(10, 20, 30, 40);
        p.lineTo(0, 0);
      }),
    ).toBe("M10 20L40 20L40 60L10 60ZL0 0");
  });

  it("rect: negative width and height are kept as they are", () => {
    expect(rec((p) => p.rect(10, 10, -4, -6))).toBe("M10 10L6 10L6 4L10 4Z");
  });

  it("a call with non-finite arguments is ignored entirely (per the spec)", () => {
    expect(
      rec((p) => {
        p.moveTo(0, 0);
        p.lineTo(Number.NaN, 1);
        p.rect(0, 0, Number.POSITIVE_INFINITY, 1);
        p.arc(0, 0, 1, 0, Number.NaN);
        p.lineTo(1, 1);
      }),
    ).toBe("M0 0L1 1");
  });
});

describe("arc / ellipse → A", () => {
  it("a full circle is split into two A commands", () => {
    expect(
      rec((p) => {
        p.arc(60, 60, 30, 0, Math.PI * 2);
        p.closePath();
      }),
    ).toBe("M90 60A30 30 0 0 1 30 60A30 30 0 0 1 90 60Z");
  });

  it("a sweep beyond 2π is also a full circle (exactly one revolution)", () => {
    const full = rec((p) => p.arc(0, 0, 10, 0, Math.PI * 2));
    expect(rec((p) => p.arc(0, 0, 10, 0, Math.PI * 10))).toBe(full);
    expect(rec((p) => p.arc(0, 0, 10, 0, -Math.PI * 10, true))).toBe(
      full.replace(/ 0 0 1 /g, " 0 0 0 "),
    );
  });

  it("an arc of π or less is one A, and more than π is two", () => {
    expect(rec((p) => p.arc(0, 0, 10, 0, Math.PI / 2))).toBe("M10 0A10 10 0 0 1 0 10");
    expect(rec((p) => p.arc(0, 0, 10, 0, Math.PI))).toBe("M10 0A10 10 0 0 1 -10 0");
    expect(rec((p) => p.arc(0, 0, 10, 0, Math.PI * 1.5))).toBe(
      "M10 0A10 10 0 0 1 -7.071 7.071A10 10 0 0 1 0 -10",
    );
  });

  it("counterclockwise has sweep flag 0", () => {
    expect(rec((p) => p.arc(0, 0, 10, 0, -Math.PI / 2, true))).toBe("M10 0A10 10 0 0 0 0 -10");
  });

  it("endAngle smaller than startAngle (clockwise) sweeps normalized into 0 to 2π", () => {
    // going from 0 to -π/2 clockwise is 3π/2 (split at 3π/4)
    expect(rec((p) => p.arc(0, 0, 10, 0, -Math.PI / 2))).toBe(
      "M10 0A10 10 0 0 1 -7.071 7.071A10 10 0 0 1 0 -10",
    );
  });

  it("an exact 2π sweep in the reverse direction is a full circle (same as the browser's arc; verified in the browser tests of the page paths)", () => {
    expect(rec((p) => p.arc(0, 0, 10, 0, Math.PI * 2, true))).toBe(
      "M10 0A10 10 0 0 0 -10 0A10 10 0 0 0 10 0",
    );
    expect(rec((p) => p.arc(0, 0, 10, Math.PI * 2, 0))).toBe(
      "M10 0A10 10 0 0 1 -10 0A10 10 0 0 1 10 0",
    );
  });

  it("a sweep of 0 gives only a line to the start point", () => {
    expect(rec((p) => p.arc(0, 0, 10, 1, 1))).toBe("M5.403 8.415");
    // counterclockwise with end > start is normalized to less than 2π rather than almost a full revolution (a value near 0 becomes near 2π)
    expect(rec((p) => p.arc(0, 0, 10, 0, 0, true))).toBe("M10 0");
  });

  it("if a subpath already exists, connects to the start point with a straight line (pie shape; 225° is split into two)", () => {
    expect(
      rec((p) => {
        p.moveTo(150, 150);
        p.arc(150, 150, 35, 0, Math.PI * 1.25);
        p.closePath();
      }),
    ).toBe("M150 150L185 150A35 35 0 0 1 136.606 182.336A35 35 0 0 1 125.251 125.251Z");
  });

  it("radius 0 is a point (a line to the start point)", () => {
    expect(rec((p) => p.arc(5, 5, 0, 0, Math.PI))).toBe("M5 5");
  });

  it("a negative radius throws IndexSizeError", () => {
    expect(() => new PathData().arc(0, 0, -1, 0, 1)).toThrowError(
      expect.objectContaining({ name: "IndexSizeError" }),
    );
    expect(() => new PathData().ellipse(0, 0, 1, -1, 0, 0, 1)).toThrow(RangeError);
  });

  it("ellipse: rotation becomes the rotation of A (in degrees)", () => {
    expect(rec((p) => p.ellipse(0, 0, 20, 10, Math.PI / 2, 0, Math.PI / 2))).toBe(
      "M0 20A20 10 90 0 1 -10 0",
    );
  });

  it("ellipse full circle", () => {
    expect(rec((p) => p.ellipse(50, 50, 20, 10, 0, 0, Math.PI * 2))).toBe(
      "M70 50A20 10 0 0 1 30 50A20 10 0 0 1 70 50",
    );
  });

  it("ellipse: if one radius is 0, a line segment", () => {
    expect(rec((p) => p.ellipse(0, 0, 10, 0, 0, 0, Math.PI))).toBe("M10 0L-10 0");
  });
});

describe("arcTo → L and A", () => {
  it("rounds a right-angle corner", () => {
    // (0,0) → (10,0) → (10,10), radius 2: tangent points are (8,0) and (10,2), turning right
    expect(
      rec((p) => {
        p.moveTo(0, 0);
        p.arcTo(10, 0, 10, 10, 2);
      }),
    ).toBe("M0 0L8 0A2 2 0 0 1 10 2");
  });

  it("a leftward turn has sweep 0", () => {
    expect(
      rec((p) => {
        p.moveTo(0, 0);
        p.arcTo(10, 0, 10, -10, 2);
      }),
    ).toBe("M0 0L8 0A2 2 0 0 0 10 -2");
  });

  it("obtuse angle", () => {
    // (0,0)→(10,0)→(20,10), θ = 135°, tangent length = r/tan(67.5°) ≈ 0.4142r
    const d = rec(
      (p) => {
        p.moveTo(0, 0);
        p.arcTo(10, 0, 20, 10, 10);
      },
      { precision: 3 },
    );
    expect(d).toBe("M0 0L5.858 0A10 10 0 0 1 12.929 2.929");
  });

  it("collinear points, radius 0, or identical points give a line to (x1, y1)", () => {
    expect(
      rec((p) => {
        p.moveTo(0, 0);
        p.arcTo(5, 0, 10, 0, 3);
      }),
    ).toBe("M0 0L5 0");
    expect(
      rec((p) => {
        p.moveTo(0, 0);
        p.arcTo(5, 0, 0, 0, 3);
      }),
    ).toBe("M0 0L5 0"); // doubles back
    expect(
      rec((p) => {
        p.moveTo(0, 0);
        p.arcTo(5, 5, 10, 0, 0);
      }),
    ).toBe("M0 0L5 5");
    expect(
      rec((p) => {
        p.moveTo(0, 0);
        p.arcTo(0, 0, 10, 0, 3);
      }),
    ).toBe("M0 0L0 0");
  });

  it("without a subpath, starts from (x1, y1)", () => {
    expect(rec((p) => p.arcTo(5, 5, 10, 0, 3))).toBe("M5 5L5 5");
  });

  it("a negative radius throws IndexSizeError", () => {
    expect(() => new PathData().arcTo(1, 1, 2, 2, -1)).toThrowError(
      expect.objectContaining({ name: "IndexSizeError" }),
    );
  });
});

describe("roundRect → A", () => {
  it("one radius", () => {
    expect(rec((p) => p.roundRect(0, 0, 20, 10, 2))).toBe(
      "M2 0L18 0A2 2 0 0 1 20 2L20 8A2 2 0 0 1 18 10L2 10A2 2 0 0 1 0 8L0 2A2 2 0 0 1 2 0ZM0 0",
    );
  });

  it("radius 0 has the same shape as rect (corners are straight)", () => {
    expect(rec((p) => p.roundRect(0, 0, 20, 10, 0))).toBe("M0 0L20 0L20 10L0 10Z");
    expect(rec((p) => p.roundRect(0, 0, 20, 10))).toBe("M0 0L20 0L20 10L0 10Z");
  });

  it("four radii (top-left, top-right, bottom-right, bottom-left). A corner of 0 is straight", () => {
    expect(rec((p) => p.roundRect(0, 0, 20, 10, [1, 0, 2, 0]))).toBe(
      "M1 0L20 0L20 8A2 2 0 0 1 18 10L0 10L0 1A1 1 0 0 1 1 0ZM0 0",
    );
  });

  it("two or three radii expand the same way as CSS border-radius", () => {
    const four = (a: number[]) => rec((p) => p.roundRect(0, 0, 40, 40, a));
    expect(rec((p) => p.roundRect(0, 0, 40, 40, [1, 2]))).toBe(four([1, 2, 1, 2]));
    expect(rec((p) => p.roundRect(0, 0, 40, 40, [1, 2, 3]))).toBe(four([1, 2, 3, 2]));
  });

  it("elliptical corner {x, y}", () => {
    expect(rec((p) => p.roundRect(0, 0, 20, 10, { x: 4, y: 2 }))).toBe(
      "M4 0L16 0A4 2 0 0 1 20 2L20 8A4 2 0 0 1 16 10L4 10A4 2 0 0 1 0 8L0 2A4 2 0 0 1 4 0ZM0 0",
    );
  });

  it("if the corners add up to more than the side, scales them down (all by the same ratio)", () => {
    // width 10 with 8 + 8 on left and right → scale 10/16. Radius 5
    expect(rec((p) => p.roundRect(0, 0, 10, 100, 8))).toBe(
      "M5 0L5 0A5 5 0 0 1 10 5L10 95A5 5 0 0 1 5 100L5 100A5 5 0 0 1 0 95L0 5A5 5 0 0 1 5 0ZM0 0",
    );
  });

  it("negative width and height are mirrored", () => {
    expect(rec((p) => p.roundRect(10, 0, -10, 5, 1))).toBe(
      "M9 0L1 0A1 1 0 0 0 0 1L0 4A1 1 0 0 0 1 5L9 5A1 1 0 0 0 10 4L10 1A1 1 0 0 0 9 0ZM10 0",
    );
  });

  it("invalid radii throw RangeError", () => {
    expect(() => new PathData().roundRect(0, 0, 1, 1, [])).toThrow(RangeError);
    expect(() => new PathData().roundRect(0, 0, 1, 1, [1, 2, 3, 4, 5])).toThrow(RangeError);
    expect(() => new PathData().roundRect(0, 0, 1, 1, -1)).toThrow(RangeError);
  });

  it("an omitted y in DOMPointInit is 0", () => {
    expect(rec((p) => p.roundRect(0, 0, 20, 10, { x: 2 }))).toBe(
      rec((p) => p.roundRect(0, 0, 20, 10, { x: 2, y: 0 })),
    );
  });
});

describe("addPath", () => {
  it("adds as is", () => {
    expect(
      rec((p) => {
        p.moveTo(0, 0);
        p.lineTo(1, 1);
        p.addPath(new PathData("M5 5L6 6"));
      }),
    ).toBe("M0 0L1 1M5 5L6 6");
  });

  it("transforms with a DOMMatrix2DInit and adds", () => {
    expect(
      rec((p) => p.addPath(new PathData("M0 0L10 0L10 10Z"), { a: 2, d: 2, e: 100, f: 50 })),
    ).toBe("M100 50L120 50L120 70Z");
  });

  it("the a..f aliases (m11..m42) also work", () => {
    expect(rec((p) => p.addPath(new PathData("M1 1"), { m41: 10, m42: 20 }))).toBe("M11 21");
  });

  it("rotation (90°)", () => {
    expect(rec((p) => p.addPath(new PathData("M10 0L10 5"), { a: 0, b: 1, c: -1, d: 0 }))).toBe(
      "M0 10L-5 10",
    );
  });

  it("A becomes the transformed ellipse: scaling, rotation, mirroring", () => {
    const arc = new PathData("M10 0A10 10 0 0 1 0 10");
    // uniform scaling: radii double
    expect(rec((p) => p.addPath(arc, { a: 2, d: 2 }))).toBe("M20 0A20 20 0 0 1 0 20");
    // non-uniform scaling: a circle becomes an ellipse (rx=20 along x, ry=10)
    expect(rec((p) => p.addPath(arc, { a: 2 }))).toBe("M20 0A20 10 0 0 1 0 10");
    // mirroring (x flip): the winding direction reverses
    expect(rec((p) => p.addPath(arc, { a: -1 }))).toBe("M-10 0A10 10 0 0 0 0 10");
  });

  it("A: transforming a rotated ellipse passes through the transformed points on the arc", () => {
    const src = new PathData("M10 0A20 10 30 0 1 -5 8");
    const m = [1.5, 0.5, -0.3, 2, 7, -3] as const;
    const dst = new PathData();
    dst.addPath(src, { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] });
    const [, rx, ry, rot, large, sweep, x, y] = src.commands[1] as readonly number[] as number[];
    const arc = arcToCenter(
      10,
      0,
      rx as number,
      ry as number,
      rot as number,
      large as number,
      sweep as number,
      x as number,
      y as number,
    );
    const [, rx2, ry2, rot2, large2, sweep2, x2, y2] = dst
      .commands[1] as readonly number[] as number[];
    const [sx2, sy2] = [m[0] * 10 + m[4], m[1] * 10 + m[5]];
    const arc2 = arcToCenter(
      sx2,
      sy2,
      rx2 as number,
      ry2 as number,
      rot2 as number,
      large2 as number,
      sweep2 as number,
      x2 as number,
      y2 as number,
    );
    expect(large2).toBe(large);
    expect(sweep2).toBe(sweep); // det = 1.5·2 + 0.5·0.3 > 0
    // transform the points that divide the original arc into 20 equal parts, and check that they satisfy the transformed ellipse's equation
    const c1 = Math.cos(arc.phi);
    const s1 = Math.sin(arc.phi);
    const cos2 = Math.cos(arc2.phi);
    const sin2 = Math.sin(arc2.phi);
    for (let i = 0; i <= 20; i++) {
      const t = arc.theta + (arc.delta * i) / 20;
      const px = arc.cx + arc.rx * Math.cos(t) * c1 - arc.ry * Math.sin(t) * s1;
      const py = arc.cy + arc.rx * Math.cos(t) * s1 + arc.ry * Math.sin(t) * c1;
      const qx = m[0] * px + m[2] * py + m[4] - arc2.cx;
      const qy = m[1] * px + m[3] * py + m[5] - arc2.cy;
      const u = (qx * cos2 + qy * sin2) / arc2.rx;
      const v = (-qx * sin2 + qy * cos2) / arc2.ry;
      expect(Math.hypot(u, v)).toBeCloseTo(1, 9);
    }
  });

  it("A: even with a transform that includes mirroring, passes through points on the arc and the direction reverses", () => {
    const src = new PathData("M10 0A20 10 30 1 1 -5 8");
    const dst = new PathData();
    dst.addPath(src, { a: -1, b: 0, c: 0, d: 1 });
    const cmd = dst.commands[1] as readonly number[];
    expect([cmd[4], cmd[5]]).toEqual([1, 0]);
    expect((((cmd[3] as number) % 180) + 180) % 180).toBeCloseTo(150, 9); // the rotation is mirrored too (30° → -30°; same as 150° with a 180° period)
    expect(cmd[1]).toBeCloseTo(20, 9);
    expect(cmd[2]).toBeCloseTo(10, 9);
  });

  it("a collapsing transform (scale factor 0) turns A into L", () => {
    expect(rec((p) => p.addPath(new PathData("M10 0A10 10 0 0 1 0 10"), { a: 0 }))).toBe(
      "M0 0L0 10",
    );
  });

  it("can add itself", () => {
    const p = new PathData("M0 0L1 1");
    p.addPath(p, { e: 10 });
    expect(p.toString()).toBe("M0 0L1 1M10 0L11 1");
  });

  it("Path2D (which cannot be read) throws TypeError", () => {
    expect(() => new PathData().addPath({} as PathData)).toThrow(TypeError);
  });

  it("a non-finite matrix does nothing", () => {
    expect(rec((p) => p.addPath(new PathData("M0 0L1 1"), { e: Number.NaN }))).toBe("");
  });

  it("the current point after adding is the end point of the added path (relative joins do not drift)", () => {
    const p = new PathData("M0 0L1 1");
    p.addPath(new PathData("M5 5L6 6Z"), { e: 1 });
    p.lineTo(9, 9);
    expect(p.toString()).toBe("M0 0L1 1M6 5L7 6ZL9 9");
  });
});

describe("precision", () => {
  it("defaults to 3 decimal places", () => {
    expect(rec((p) => p.lineTo(1 / 3, 2 / 3))).toBe("M0.333 0.667");
  });

  it("can be set (constructor and toString argument)", () => {
    expect(rec((p) => p.lineTo(1 / 3, 2 / 3), { precision: 1 })).toBe("M0.3 0.7");
    expect(rec((p) => p.lineTo(1 / 3, 2 / 3), { precision: 0 })).toBe("M0 1");
    expect(new PathData("M0.123456 1").toString(5)).toBe("M0.12346 1");
  });

  it("copying and building from d carry over the precision. Values before rounding are preserved", () => {
    const a = new PathData("M0.123456 0", { precision: 5 });
    expect(a.toString()).toBe("M0.12346 0");
    expect(new PathData(a).toString()).toBe("M0.12346 0");
    expect(new PathData(a, { precision: 2 }).toString()).toBe("M0.12 0");
    expect(a.commands[0]).toEqual(["M", 0.123456, 0]);
  });

  it("-0 is written as 0. A negative number that rounds to 0 is also 0", () => {
    expect(rec((p) => p.lineTo(-0, -0.0001))).toBe("M0 0");
  });

  it("an invalid precision throws RangeError", () => {
    expect(() => new PathData(undefined, { precision: -1 })).toThrow(RangeError);
    expect(() => new PathData(undefined, { precision: 1.5 })).toThrow(RangeError);
    expect(() => new PathData().toString(21)).toThrow(RangeError);
  });
});

describe("reading out", () => {
  it("toJSON is the d string (it becomes a string through JSON.stringify)", () => {
    const p = new PathData("M0 0L1.23456 1");
    expect(p.toJSON()).toBe("M0 0L1.235 1");
    expect(JSON.stringify({ d: p })).toBe('{"d":"M0 0L1.235 1"}');
  });

  it("commands is the normalized command list", () => {
    expect(new PathData("M0 0h10v10z").commands).toEqual([
      ["M", 0, 0],
      ["L", 10, 0],
      ["L", 10, 10],
      ["Z"],
    ]);
  });
});

describe("bounds", () => {
  const b = (d: string) => new PathData(d).bounds();

  it("empty or M alone gives null", () => {
    expect(b("")).toBeNull();
    expect(b("M5 5")).toBeNull();
  });

  it("line", () => {
    expect(b("M10 20L30 5")).toEqual({ x: 10, y: 5, width: 20, height: 15 });
  });

  it("rectangle, Z", () => {
    expect(rec(() => {})).toBe("");
    const p = new PathData();
    p.rect(10, 20, 30, 40);
    expect(p.bounds()).toEqual({ x: 10, y: 20, width: 30, height: 40 });
  });

  it("quadratic Bézier uses the extremum of the curve, not the control point", () => {
    // M0 0 Q50 100 100 0: the extremum of y is 50 at t=0.5
    expect(b("M0 0Q50 100 100 0")).toEqual({ x: 0, y: 0, width: 100, height: 50 });
  });

  it("cubic Bézier uses the extremum of the curve", () => {
    // M0 0 C0 100 100 100 100 0: the extremum of y is 75 at t=0.5
    expect(b("M0 0C0 100 100 100 100 0")).toEqual({ x: 0, y: 0, width: 100, height: 75 });
  });

  it("circle (full circle of arc)", () => {
    const p = new PathData();
    p.arc(50, 50, 20, 0, Math.PI * 2);
    const r = p.bounds() as Bounds;
    expect(r.x).toBeCloseTo(30, 9);
    expect(r.y).toBeCloseTo(30, 9);
    expect(r.width).toBeCloseTo(40, 9);
    expect(r.height).toBeCloseTo(40, 9);
  });

  it("semicircle and quarter circle", () => {
    const p = new PathData();
    p.arc(0, 0, 10, 0, Math.PI / 2); // right → down. x ∈ [0,10], y ∈ [0,10]
    const r = p.bounds() as Bounds;
    expect([r.x, r.y, r.width, r.height].map((v) => Math.round(v * 1e9) / 1e9)).toEqual([
      0, 0, 10, 10,
    ]);
  });

  it("rotated ellipse", () => {
    const p = new PathData();
    p.ellipse(0, 0, 20, 10, Math.PI / 2, 0, Math.PI * 2); // rotating by 90° makes it tall
    const r = p.bounds() as Bounds;
    expect(r.width).toBeCloseTo(20, 9);
    expect(r.height).toBeCloseTo(40, 9);
  });

  it("an arc not closed at its endpoints covers only the range it passes through", () => {
    const p = new PathData();
    p.arc(0, 0, 10, 0, Math.PI * 0.25); // 0° to 45°: x ∈ [7.07, 10]
    const r = p.bounds() as Bounds;
    expect(r.x).toBeCloseTo(7.0710678, 6);
    expect(r.width).toBeCloseTo(10 - 7.0710678, 6);
  });
});

describe("deterministic and round trip", () => {
  const sample = () => {
    const p = new PathData();
    p.moveTo(10, 10);
    p.lineTo(50.123456, 10);
    p.quadraticCurveTo(60, 20, 50, 30);
    p.bezierCurveTo(40, 40, 20, 40, 10, 30);
    p.arc(30, 30, 15, 0.3, 4.2);
    p.arcTo(80, 30, 80, 60, 7);
    p.ellipse(60, 80, 20, 8, 0.4, 0, Math.PI * 2);
    p.closePath();
    p.rect(1, 2, 3, 4);
    p.roundRect(5, 5, 40, 20, [6, 3, { x: 4, y: 2 }]);
    p.addPath(new PathData("M0 0h5v5z"), { a: 1.5, b: 0.2, c: -0.2, d: 1.5, e: 3, f: 4 });
    return p;
  };

  it("recording the same operations gives the same string (every time)", () => {
    const a = sample().toString();
    for (let i = 0; i < 5; i++) expect(sample().toString()).toBe(a);
    expect(JSON.stringify(sample())).toBe(JSON.stringify(a));
  });

  it("parse(serialize(x)) == x: re-reading a written d and writing it out again gives the same result", () => {
    const d = sample().toString();
    expect(new PathData(d).toString()).toBe(d);
    // stays the same after two passes (fixed point)
    expect(new PathData(new PathData(d).toString()).toString()).toBe(d);
  });

  it("command lists also match after a round trip (between rounded values)", () => {
    const d = sample().toString();
    const once = new PathData(d);
    const twice = new PathData(once.toString());
    expect(twice.commands).toEqual(once.commands);
  });

  it("is a fixed point under round trip even when the precision changes", () => {
    for (const precision of [0, 1, 2, 3, 6]) {
      const d = sample().toString(precision);
      expect(new PathData(d, { precision }).toString()).toBe(d);
    }
  });

  it("d written with relative commands, shorthand, or comma separators is also a fixed point under round trip once normalized", () => {
    const src = "m10-20l5.5.5 3 4h-2v7c1 1 2 2 3-3s2 2 3 3q1 1 2-2t3 3a5 5 0 1 1 4 4zm1 1l1 1";
    const once = new PathData(src).toString();
    expect(new PathData(once).toString()).toBe(once);
  });
});
