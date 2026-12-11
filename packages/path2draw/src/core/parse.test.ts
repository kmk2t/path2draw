import { describe, expect, it } from "vitest";
import { readD } from "../../testing/path-d.ts";
import { parsePathData } from "./parse.ts";

const written = (n: number) => {
  const r = Number(n.toFixed(3));
  return r === 0 ? "0" : String(r);
};

const norm = (d: string) =>
  parsePathData(d)
    .commands.map(([letter, ...n]) => letter + n.map(written).join(" "))
    .join("");

describe("number grammar (SVG 1.1 §8.3.9)", () => {
  it("exponent notation", () => {
    expect(norm("M1e2 3E-1L-1.5e+1 .5e1")).toBe("M100 0.3L-15 5");
  });

  it("separated by a sign (-1-2)", () => {
    expect(norm("M10-20L-1-2")).toBe("M10 -20L-1 -2");
    expect(norm("M0 0L+1+2")).toBe("M0 0L1 2");
  });

  it("separated by a decimal point (1.5.5 is 1.5 and .5)", () => {
    expect(norm("M1.5.5L.5.5")).toBe("M1.5 0.5L0.5 0.5");
  });

  it("reads 1. and .5", () => {
    expect(norm("M1. 2.L.5 .25")).toBe("M1 2L0.5 0.25");
  });

  it("a mix of commas and whitespace (newline, tab, FF)", () => {
    expect(norm("M 10 , 20\n\tL\f30,40  ,  50 60")).toBe("M10 20L30 40L50 60");
  });

  it("commands packed without whitespace", () => {
    expect(norm("M0,0L10,0L10,10Z")).toBe("M0 0L10 0L10 10Z");
  });
});

describe("omitting command repetition", () => {
  it("L can be repeated", () => {
    expect(norm("M0 0L1 1 2 2 3 3")).toBe("M0 0L1 1L2 2L3 3");
  });

  it("coordinate pairs after M are L (and after m are l)", () => {
    expect(norm("M0 0 1 1 2 2")).toBe("M0 0L1 1L2 2");
    expect(norm("m1 1 1 1 1 1")).toBe("M1 1L2 2L3 3");
  });

  it("C, Q, and A can also be repeated", () => {
    expect(norm("M0 0C1 1 2 2 3 3 4 4 5 5 6 6")).toBe("M0 0C1 1 2 2 3 3C4 4 5 5 6 6");
    expect(norm("M0 0Q1 1 2 2 3 3 4 4")).toBe("M0 0Q1 1 2 2Q3 3 4 4");
    expect(norm("M0 0A5 5 0 0 1 10 0 5 5 0 0 1 20 0")).toBe("M0 0A5 5 0 0 1 10 0A5 5 0 0 1 20 0");
  });

  it("repetition with a comma in between", () => {
    expect(norm("M0 0L1 1, 2 2")).toBe("M0 0L1 1L2 2");
  });
});

describe("normalization to absolute coordinates", () => {
  it("relative commands (m l h v c q a)", () => {
    expect(norm("M10 10l5 5h10v-5c1 1 2 2 3 3q1 1 2 2")).toBe(
      "M10 10L15 15L25 15L25 10C26 11 27 12 28 13Q29 14 30 15",
    );
  });

  it("H and V become L", () => {
    expect(norm("M1 2H10V20")).toBe("M1 2L10 2L10 20");
    expect(norm("M1 2h10v20H0")).toBe("M1 2L11 2L11 22L0 22");
  });

  it("a relative command after Z is based on the subpath start", () => {
    expect(norm("M10 10L20 10L20 20zl5 5")).toBe("M10 10L20 10L20 20ZL15 15");
    expect(norm("M10 10L20 10zm5 5l1 1")).toBe("M10 10L20 10ZM15 15L16 16");
  });

  it("a leading m is treated as absolute", () => {
    expect(norm("m10 20l1 1")).toBe("M10 20L11 21");
  });

  it("multiple subpaths", () => {
    expect(norm("M0 0L1 1ZM5 5L6 6Z")).toBe("M0 0L1 1ZM5 5L6 6Z");
  });

  it("consecutive M: the last one wins. Consecutive Z collapse to one", () => {
    expect(norm("M0 0M1 1L2 2")).toBe("M1 1L2 2");
    expect(norm("M0 0L1 1ZZ")).toBe("M0 0L1 1Z");
  });
});

describe("expansion of S and T", () => {
  it("S: if the previous is C, the reflection of the second control point", () => {
    // current point (3,3), previous second control point (2,2) → reflection is (4,4)
    expect(norm("M0 0C1 1 2 2 3 3S5 5 6 6")).toBe("M0 0C1 1 2 2 3 3C4 4 5 5 6 6");
  });

  it("S: if the previous is not C/S, the current point is the first control point", () => {
    expect(norm("M1 1S5 5 6 6")).toBe("M1 1C1 1 5 5 6 6");
    expect(norm("M0 0L2 2S5 5 6 6")).toBe("M0 0L2 2C2 2 5 5 6 6");
  });

  it("consecutive S chain the reflection", () => {
    expect(norm("M0 0C0 1 1 2 2 2S4 3 4 4S6 5 6 6")).toBe(
      "M0 0C0 1 1 2 2 2C3 2 4 3 4 4C4 5 6 5 6 6",
    );
  });

  it("relative s", () => {
    expect(norm("M0 0C1 1 2 2 3 3s2 2 3 3")).toBe("M0 0C1 1 2 2 3 3C4 4 5 5 6 6");
  });

  it("T: if the previous is Q, the reflection of the control point", () => {
    // current point (2,0), previous control point (1,1) → reflection is (3,-1)
    expect(norm("M0 0Q1 1 2 0T4 0")).toBe("M0 0Q1 1 2 0Q3 -1 4 0");
  });

  it("T: if the previous is not Q/T, the current point is the control point (becomes a line)", () => {
    expect(norm("M0 0L2 0T4 0")).toBe("M0 0L2 0Q2 0 4 0");
  });

  it("consecutive T chain the reflection", () => {
    expect(norm("M0 0Q1 1 2 0T4 0T6 0")).toBe("M0 0Q1 1 2 0Q3 -1 4 0Q5 1 6 0");
  });

  it("T after C does not reflect and uses the current point", () => {
    expect(norm("M0 0C1 1 2 2 3 3T5 5")).toBe("M0 0C1 1 2 2 3 3Q3 3 5 5");
  });
});

describe("A (elliptical arc)", () => {
  it("flags can be written packed together", () => {
    expect(norm("M0 0a5 5 0 00.5.5")).toBe("M0 0A5 5 0 0 0 0.5 0.5");
    expect(norm("M0 0A5 5 0 1110 0")).toBe("M0 0A5 5 0 1 1 10 0");
  });

  it("radii are made absolute", () => {
    expect(norm("M0 0A-5 -3 0 0 1 10 0")).toBe("M0 0A5 3 0 0 1 10 0");
  });

  it("a radius of 0 becomes a line", () => {
    expect(norm("M0 0A0 5 0 0 1 10 0")).toBe("M0 0L10 0");
    expect(norm("M0 0A5 0 0 0 1 10 0")).toBe("M0 0L10 0");
  });

  it("omitted if the end point equals the current point", () => {
    expect(norm("M1 1A5 5 0 0 1 1 1L2 2")).toBe("M1 1L2 2");
  });

  it("relative a", () => {
    expect(norm("M10 10a5 5 0 0 1 10 0")).toBe("M10 10A5 5 0 0 1 20 10");
  });
});

describe("grammar errors (as in browsers, stop and keep what came before)", () => {
  it("empty unless it starts with M or m", () => {
    const r = parsePathData("L 1 1");
    expect(r.commands).toEqual([]);
    expect(r.error?.index).toBe(0);
  });

  it("an empty string or whitespace only is an empty path with no error", () => {
    expect(parsePathData("")).toEqual({ commands: [], error: null });
    expect(parsePathData(" \n ")).toEqual({ commands: [], error: null });
  });

  it("a group with too few arguments is dropped", () => {
    const r = parsePathData("M0 0L1 1 2");
    expect(norm("M0 0L1 1 2")).toBe("M0 0L1 1");
    expect(r.error).not.toBeNull();
  });

  it("stops at an invalid character midway", () => {
    expect(norm("M0 0L1 1X2 2L3 3")).toBe("M0 0L1 1");
    expect(parsePathData("M0 0L1 1X2 2").error?.index).toBe(8);
  });

  it("A flag other than 0 or 1 is an error", () => {
    expect(parsePathData("M0 0A1 1 0 2 0 5 5").error).not.toBeNull();
  });

  it("a comma right after a command, consecutive commas after a number, and a trailing comma are errors", () => {
    expect(parsePathData("M,0 0").error).not.toBeNull();
    expect(parsePathData("M0,,0").error).not.toBeNull();
    expect(parsePathData("M0 0L1 1,").error).not.toBeNull();
  });

  it("an incomplete exponent (1e) is an error", () => {
    expect(parsePathData("M1e 0").error).not.toBeNull();
  });

  it("an out-of-range number (1e999) is an error", () => {
    expect(parsePathData("M1e999 0").error).not.toBeNull();
  });
});

describe("the tests read d with testing/path-d.ts, which reads valid d as parsePathData does", () => {
  it.each([
    "M1e2 3E-1L-1.5e+1 .5e1",
    "M10-20L-1-2",
    "M1.5.5L.5.5",
    "M 10 , 20\n\tL\f30,40  ,  50 60",
    "M0 0 1 1 2 2",
    "m1 1 1 1 1 1",
    "M0 0C1 1 2 2 3 3 4 4 5 5 6 6",
    "M0 0Q1 1 2 2 3 3 4 4",
    "M0 0A5 5 0 0 1 10 0 5 5 0 0 1 20 0",
    "M10 10l5 5h10v-5c1 1 2 2 3 3q1 1 2 2",
    "M1 2h10v20H0",
    "M10 10L20 10L20 20zl5 5",
    "M10 10L20 10zm5 5l1 1",
    "M0 0M1 1L2 2",
    "M0 0L1 1ZZ",
    "M0 0C0 1 1 2 2 2S4 3 4 4S6 5 6 6",
    "M0 0C1 1 2 2 3 3s2 2 3 3",
    "M0 0L2 2S5 5 6 6",
    "M0 0Q1 1 2 0T4 0T6 0",
    "M0 0C1 1 2 2 3 3T5 5",
    "M0 0a5 5 0 00.5.5",
    "M0 0A5 5 0 1110 0",
    "M0 0A-5 -3 0 0 1 10 0",
    "M0 0A0 5 0 0 1 10 0",
    "M1 1A5 5 0 0 1 1 1L2 2",
    "M 300 200 h -150 a 150 150 0 1 0 150 -150 z",
    "M10 10c10 0 20 10 20 20l-20 0zM50 50l10 0",
  ])("%s", (d) => {
    expect(readD(d)).toEqual(parsePathData(d).commands);
  });
});

describe("W3C examples", () => {
  // SVG 1.1 §8.3 path data examples, and the BNF examples from §8.3.9
  it("§8.3.2 triangle: M 100 100 L 300 100 L 200 300 z", () => {
    expect(norm("M 100 100 L 300 100 L 200 300 z")).toBe("M100 100L300 100L200 300Z");
  });

  it("§8.3 BNF examples: M 10,20 L 30,40 / M10-20 / M.5.5", () => {
    expect(norm("M 10,20 L 30,40")).toBe("M10 20L30 40");
    expect(norm("M10-20")).toBe("M10 -20");
    expect(norm("M.5.5")).toBe("M0.5 0.5");
  });

  it("§8.3.9 examples: M 100 100 L 200 200 / M100 100L200 200 / M 100 100 200 200 (implicit L)", () => {
    const want = "M100 100L200 200";
    expect(norm("M 100 100 L 200 200")).toBe(want);
    expect(norm("M100 100L200 200")).toBe(want);
    expect(norm("M 100 100 200 200")).toBe(want);
    expect(norm("M 100 100 L 200 200 \n\t")).toBe(want);
  });

  it("§8.3.4 H, V, and relative example: M 10 10 H 90 V 90 H 10 L 10 10", () => {
    expect(norm("M 10 10 H 90 V 90 H 10 L 10 10")).toBe("M10 10L90 10L90 90L10 90L10 10");
    expect(norm("M 10 10 h 80 v 80 h -80 z")).toBe("M10 10L90 10L90 90L10 90Z");
  });

  it("§8.3.6 cubic Bézier example: M 100 200 C 100 100 250 100 250 200 S 400 300 400 200", () => {
    expect(norm("M 100 200 C 100 100 250 100 250 200 S 400 300 400 200")).toBe(
      "M100 200C100 100 250 100 250 200C250 300 400 300 400 200",
    );
  });

  it("§8.3.7 quadratic Bézier example: M 200 300 Q 400 50 600 300 T 1000 300", () => {
    expect(norm("M 200 300 Q 400 50 600 300 T 1000 300")).toBe(
      "M200 300Q400 50 600 300Q800 550 1000 300",
    );
  });

  it("§8.3.8 elliptical arc example: M 300 200 h -150 a 150 150 0 1 0 150 -150 z", () => {
    expect(norm("M 300 200 h -150 a 150 150 0 1 0 150 -150 z")).toBe(
      "M300 200L150 200A150 150 0 1 0 300 50Z",
    );
  });

  it("§8.3.3 multiple subpaths example", () => {
    expect(norm("M 100 100 L 300 100 L 200 300 z M 400 100 L 600 100 L 500 300 z")).toBe(
      "M100 100L300 100L200 300ZM400 100L600 100L500 300Z",
    );
  });
});
