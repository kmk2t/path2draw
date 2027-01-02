import { describe, expect, it } from "vitest";
import { PathData } from "./path-data.ts";

const rec = (f: (p: PathData) => void) => {
  const p = new PathData();
  f(p);
  return p.toString();
};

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
    const d = rec((p) => {
      p.moveTo(0, 0);
      p.arcTo(10, 0, 20, 10, 10);
    });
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

describe("precision", () => {
  it("defaults to 3 decimal places", () => {
    expect(rec((p) => p.lineTo(1 / 3, 2 / 3))).toBe("M0.333 0.667");
  });

  it("-0 is written as 0. A negative number that rounds to 0 is also 0", () => {
    expect(rec((p) => p.lineTo(-0, -0.0001))).toBe("M0 0");
  });
});
