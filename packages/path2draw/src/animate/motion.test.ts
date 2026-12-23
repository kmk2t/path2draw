import { describe, expect, it } from "vitest";
import {
  boundsOfMotion,
  easeInOut,
  lengthOf,
  movingOf,
  poseAt,
  secondsOfOneRound,
} from "./motion.ts";

type Shape = Parameters<typeof movingOf>[0];
type Motion = Extract<Shape, { type: "path" }>["motion"];

const box = (motion: Motion, rest: Partial<Shape> = {}): Shape =>
  ({
    type: "path",
    id: "a",
    z: "V",
    d: "M0 0H40V20H0Z",
    transform: [1, 0, 0, 1, 100, 50],
    style: { fillStyle: "#f00" },
    motion,
    ...rest,
  }) as Shape;

function shownAt(motion: Motion, seconds: number) {
  const moving = movingOf(box(motion));
  if (!moving) throw new Error("the shape does not move");
  const { matrix, opacity } = poseAt(moving, seconds);
  const [a, b, c, d, e, f] = matrix;
  const at = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f].map((v) => v + 0);
  return {
    middle: at(120, 60),
    turns: Math.atan2(b, a) / (2 * Math.PI),
    scale: Math.hypot(a, b),
    opacity,
  };
}
const REST = { middle: [120, 60], turns: 0, scale: 1, opacity: 1 };
const close = (value: object) =>
  JSON.parse(JSON.stringify(value), (_key, v) =>
    typeof v === "number" ? expect.closeTo(v, 6) : v,
  );

describe("easeInOut", () => {
  it("is cubic-bezier(0.42, 0, 0.58, 1)", () => {
    for (let i = 0; i <= 100; i++) {
      const x = i / 100;
      let [low, high] = [0, 1];
      for (let k = 0; k < 50; k++) {
        const t = (low + high) / 2;
        const reached = 3 * (1 - t) ** 2 * t * 0.42 + 3 * (1 - t) * t ** 2 * 0.58 + t ** 3;
        if (reached < x) low = t;
        else high = t;
      }
      expect(easeInOut(x)).toBeCloseTo(3 * low ** 2 - 2 * low ** 3, 9);
    }
  });
});

const QUARTER = easeInOut(0.25);

describe("how a shape is shown at a time", () => {
  it.each<[string, Motion, number, Partial<typeof REST>]>([
    ["move, before", { type: "move", x: 30, y: -10, duration: 2, delay: 1 }, 0.5, {}],
    [
      "move, a quarter",
      { type: "move", x: 30, y: -10, duration: 2, delay: 1 },
      1.5,
      {
        middle: [120 + 30 * QUARTER, 60 - 10 * QUARTER],
      },
    ],
    [
      "move, half",
      { type: "move", x: 30, y: -10, duration: 2, delay: 1 },
      2,
      { middle: [135, 55] },
    ],
    [
      "move, after",
      { type: "move", x: 30, y: -10, duration: 2, delay: 1 },
      9,
      {
        middle: [150, 50],
      },
    ],
    ["rotate, half", { type: "rotate", turns: 0.5, duration: 2 }, 1, { turns: 0.25 }],
    ["rotate the other way", { type: "rotate", turns: -0.5, duration: 2 }, 1, { turns: -0.25 }],
    ["scale, half", { type: "scale", scale: 3, duration: 2 }, 1, { scale: 2 }],
    ["scale to nothing", { type: "scale", scale: 0, duration: 2 }, 2, { scale: 0 }],
    ["fade in, before", { type: "fade", to: "in", duration: 2, delay: 1 }, 0, { opacity: 0 }],
    ["fade in, a quarter", { type: "fade", to: "in", duration: 2 }, 0.5, { opacity: QUARTER }],
    ["fade in, after", { type: "fade", to: "in", duration: 2 }, 3, { opacity: 1 }],
    ["fade out, before", { type: "fade", to: "out", duration: 2, delay: 1 }, 0, { opacity: 1 }],
    ["fade out, after", { type: "fade", to: "out", duration: 2 }, 3, { opacity: 0 }],
    ["blink, on its way out", { type: "blink", duration: 2 }, 0.5, { opacity: 0.5 }],
    ["blink, gone", { type: "blink", duration: 2 }, 1, { opacity: 0 }],
    ["blink, on its way back", { type: "blink", duration: 2 }, 1.5, { opacity: 0.5 }],
    ["blink, after", { type: "blink", duration: 2 }, 5, { opacity: 1 }],
  ])("%s", (_, motion, seconds, expected) => {
    expect(shownAt(motion, seconds)).toEqual(close({ ...REST, ...expected }));
  });

  const move = { type: "move", x: 40, y: 0, duration: 2, delay: 1 } as const;
  const placesAt = (repeat: "once" | "loop" | "alternate", ...times: number[]) =>
    times.map((seconds) => (shownAt({ ...move, repeat }, seconds).middle[0] as number) - 120);

  it("once stays at the end", () => {
    expect(placesAt("once", 0, 1, 2, 3, 4, 5)).toEqual(close([0, 0, 20, 40, 40, 40]));
  });
  it("loop starts again", () => {
    expect(placesAt("loop", 0, 1, 2, 3, 3.5, 4, 6)).toEqual(
      close([0, 0, 20, 0, 40 * QUARTER, 20, 20]),
    );
  });
  it("alternate goes there and back", () => {
    expect(placesAt("alternate", 0, 1, 2, 3, 4, 4.5, 5, 6)).toEqual(
      close([0, 0, 20, 40, 20, 40 * QUARTER, 0, 20]),
    );
  });
});

describe("which shapes move, and for how long", () => {
  const spin = { type: "rotate", turns: 1, duration: 4 } as const;

  it("not one without a motion, a hidden one, or one that is not painted", () => {
    expect(movingOf(box(undefined))).toBeUndefined();
    expect(movingOf(box(spin, { hidden: true }))).toBeUndefined();
    expect(movingOf(box(spin, { style: {} }))).toBeUndefined();
    expect(movingOf(box(spin))).toBeDefined();
  });

  it("counts the motions that end, with their delay, and tells whether one goes on", () => {
    const of = (...motions: Motion[]) =>
      lengthOf({ shapes: Object.fromEntries(motions.map((m, i) => [`s${i}`, box(m)])) });
    expect(of(undefined)).toEqual({ seconds: 0, endless: false });
    expect(of(spin, { ...spin, duration: 1, delay: 3.5 })).toEqual({
      seconds: 4.5,
      endless: false,
    });
    expect(of(spin, { ...spin, duration: 9, repeat: "loop" })).toEqual({
      seconds: 4,
      endless: true,
    });
    expect(of({ ...spin, repeat: "alternate" })).toEqual({ seconds: 0, endless: true });
  });
});

describe("the box of a whole motion", () => {
  const boxOf = (motion: Motion, rest?: Partial<Shape>) => {
    const shape = box(motion, rest);
    return boundsOfMotion(shape, movingOf(shape) as NonNullable<ReturnType<typeof movingOf>>);
  };
  const duration = 1;

  it.each<[string, Motion, number[]]>([
    ["move", { type: "move", x: 30, y: -10, duration }, [100, 40, 70, 30]],
    ["scale", { type: "scale", scale: 2, duration }, [80, 40, 80, 40]],
    ["scale down", { type: "scale", scale: 0.5, duration }, [100, 50, 40, 20]],
    ["fade", { type: "fade", to: "in", duration }, [100, 50, 40, 20]],
  ])("%s", (_, motion, [x, y, width, height]) => {
    expect(boxOf(motion)).toEqual({ x, y, width, height });
  });

  it("rotate: a circle around the middle, with the shadow beside it", () => {
    const reach = Math.hypot(20, 10);
    const spin: Motion = { type: "rotate", turns: 1, duration };
    expect(boxOf(spin)).toEqual(
      close({ x: 120 - reach, y: 60 - reach, width: 2 * reach, height: 2 * reach }),
    );
    const style = { fillStyle: "#f00", shadowColor: "#000", shadowOffsetX: 5, shadowOffsetY: -7 };
    expect(boxOf(spin, { style })).toEqual(
      close({ x: 120 - reach, y: 53 - reach, width: 2 * reach + 5, height: 2 * reach + 7 }),
    );
  });
});

describe("the seconds of one round, which a preview plays", () => {
  it("are the delay and the duration, there and back when it alternates", () => {
    const motion = { type: "blink", duration: 2, delay: 0.5 } as const;
    expect(secondsOfOneRound(box(motion))).toBe(2.5);
    expect(secondsOfOneRound(box({ ...motion, repeat: "loop" }))).toBe(2.5);
    expect(secondsOfOneRound(box({ ...motion, repeat: "alternate" }))).toBe(4.5);
  });

  it("are 0 for a shape that is gone, hidden or without a motion", () => {
    expect(secondsOfOneRound(undefined)).toBe(0);
    expect(secondsOfOneRound(box(undefined))).toBe(0);
    expect(secondsOfOneRound(box({ type: "blink", duration: 2 }, { hidden: true }))).toBe(0);
  });
});
