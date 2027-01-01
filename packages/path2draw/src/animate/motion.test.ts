import { describe, expect, it } from "vitest";
import {
  boundsOfMotion,
  isMoving,
  lengthOf,
  type Moving,
  morphedAt,
  motionsOf,
  movingAround,
  movingOf,
  poseAt,
  secondsOfOneRound,
} from "./motion.ts";

type Shape = Parameters<typeof movingOf>[0];
type Motion = Extract<Shape, { type: "path" }>["motion"];
type ShapeMotion = NonNullable<Motion>;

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

/** `ease-in-out` of CSS at a quarter of its time */
const QUARTER = 0.129161931;

const IN_OUT: Motion = { type: "fade", to: "in-out", duration: 2, delay: 1, stay: 3 };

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
    ["fade in and out, on its way in", IN_OUT, 1.5, { opacity: QUARTER }],
    ["fade in and out, there", IN_OUT, 4, { opacity: 1 }],
    ["fade in and out, on its way out", IN_OUT, 6.5, { opacity: 1 - QUARTER }],
    ["fade in and out, after", IN_OUT, 9, { opacity: 0 }],
    [
      "an even fade",
      { type: "fade", to: "out", duration: 2, easing: "linear" },
      0.5,
      { opacity: 0.75 },
    ],
    ["an even blink", { type: "blink", duration: 2, easing: "linear" }, 0.75, { opacity: 0.25 }],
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
    expect(movingOf(box({ type: "morph", d: "M5 5", duration: 1 }))).toBeUndefined();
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
    expect(of(IN_OUT)).toEqual({ seconds: 8, endless: false });
    expect(of({ type: "draw", to: "in-out", duration: 2 })).toEqual({ seconds: 5, endless: false });
    expect(of({ ...spin, repeat: "alternate" })).toEqual({ seconds: 0, endless: true });
  });
});

describe("the filter of a group", () => {
  const filter = [{ type: "mosaic", duration: 2 }] as const;
  const a = box(undefined, { groups: ["g"], groupFilters: { g: filter } });
  const motions = (...rest: Parameters<typeof motionsOf>) => motionsOf(...rest).filters;

  it("counts as a motion, and is played alone with the id of the group", () => {
    const scene = { shapes: { a } };
    expect(lengthOf(scene)).toEqual({ seconds: 2, endless: false });
    expect([...motions(scene, "g").groups.keys()]).toEqual(["g"]);
    expect(motions(scene, "a").groups.size).toBe(0);
    expect(secondsOfOneRound(motionsOf(scene, "g"))).toBe(2);
    expect(isMoving(motionsOf(scene, "a"))).toBe(false);
  });
});

describe("the seconds of a drawing with filters", () => {
  const of = (motion: Motion, filter: object, rest: object = {}) =>
    lengthOf({ shapes: { a: box(motion, { filter: [filter], ...rest } as Partial<Shape>) } });
  const mosaic = { type: "mosaic", duration: 2, delay: 0.5 } as const;

  it("count a filter as a motion with the same times", () => {
    expect(of(undefined, mosaic)).toEqual({ seconds: 2.5, endless: false });
    expect(of(undefined, { ...mosaic, to: "in-out" })).toEqual({ seconds: 5.5, endless: false });
    expect(of({ type: "blink", duration: 4 }, { ...mosaic, repeat: "loop" })).toEqual({
      seconds: 4,
      endless: true,
    });
  });

  it("are 0 when nothing of the shape is drawn", () => {
    for (const rest of [{ hidden: true }, { style: {} }]) {
      expect(of(undefined, mosaic, rest)).toEqual({ seconds: 0, endless: false });
    }
  });
});

describe("how far a morph is from the form of its shape", () => {
  const at = (motion: object, ...times: number[]) =>
    times.map((seconds) =>
      morphedAt(
        { type: "morph", d: "M0 0L9 9", duration: 2, easing: "linear", ...motion } as ShapeMotion,
        seconds,
      ),
    );

  it("goes away from it, comes from the other form, or comes, stays and goes back", () => {
    expect(at({}, 0, 0.5, 2, 9)).toEqual([0, 0.25, 1, 1]);
    expect(at({ to: "in", delay: 1 }, 0, 1, 1.5, 3, 9)).toEqual([1, 1, 0.75, 0, 0]);
    expect(at({ to: "in-out", stay: 3 }, 0, 1, 2, 5, 6, 7)).toEqual([
      1,
      0.5,
      0,
      0,
      expect.closeTo(0.5),
      1,
    ]);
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

  it("morph: around both forms, each with its line and its transform", () => {
    const d = "M-20 5H10V60Z";
    const motion: Motion = { type: "morph", d, duration };
    expect(boxOf(motion)).toEqual({ x: 80, y: 50, width: 60, height: 60 });
    const lineJoin = "round";
    expect(boxOf(motion, { style: { strokeStyle: "#000", lineWidth: 4, lineJoin } })).toEqual({
      x: 78,
      y: 48,
      width: 64,
      height: 64,
    });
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
  const secondsOf = (motion: Motion, rest?: Partial<Shape>) =>
    secondsOfOneRound(motionsOf({ shapes: { a: box(motion, rest) } }, "a"));

  it("are the delay and the duration, there and back when it alternates", () => {
    const motion = { type: "blink", duration: 2, delay: 0.5 } as const;
    expect(secondsOf(motion)).toBe(2.5);
    expect(secondsOf({ ...motion, repeat: "loop" })).toBe(2.5);
    expect(secondsOf({ ...motion, repeat: "alternate" })).toBe(4.5);
  });

  it("are 0 for a shape that is gone, hidden or without a motion", () => {
    expect(secondsOfOneRound(motionsOf({ shapes: {} }, "a"))).toBe(0);
    expect(secondsOf(undefined)).toBe(0);
    expect(secondsOf({ type: "blink", duration: 2 }, { hidden: true })).toBe(0);
  });
});

describe("the motion of a group", () => {
  const spin = { type: "rotate", turns: 1, duration: 4 } as const;
  const blink = { type: "blink", duration: 1 } as const;
  const slide = { type: "move", x: 30, y: 0, duration: 2 } as const;
  type GroupMotions = Extract<Shape, { type: "path" }>["groupMotions"];

  const member = (
    id: string,
    x: number,
    path: string,
    groupMotions?: GroupMotions,
    rest: Partial<Shape> = {},
  ): Shape =>
    ({
      ...box(undefined),
      id,
      z: `${id}V`,
      transform: [1, 0, 0, 1, x, 0],
      groups: path.split("/"),
      ...(groupMotions && { groupMotions }),
      ...rest,
    }) as Shape;
  const scene = (...shapes: Shape[]) => ({
    shapes: Object.fromEntries(shapes.map((s) => [s.id, s])),
  });
  const groupsIn = (...shapes: Shape[]) => Object.fromEntries(motionsOf(scene(...shapes)).groups);

  it("goes around the middle of the boxes that are drawn: a locked shape counts, a hidden one does not", () => {
    const g = { g: spin };
    expect(
      groupsIn(
        member("a", 0, "g", g),
        member("b", 60, "g", g, { locked: true }),
        member("c", 500, "g", g, { hidden: true }),
        member("d", 900, "g", g, { style: {} }),
      ),
    ).toEqual({ g: { motion: spin, middle: [50, 10] } });
  });

  it("is that of the lowest shape that has one, also when the copies differ or some have none", () => {
    const moving = { g: { motion: spin, middle: [50, 10] } };
    const [a, b] = [member("a", 0, "g", { g: spin }), member("b", 60, "g", { g: blink })];
    expect(groupsIn(a, b)).toEqual(moving);
    expect(groupsIn(b, a)).toEqual(moving);
    expect(groupsIn(member("0", 0, "g"), { ...b, groupMotions: { g: spin } } as Shape)).toEqual(
      moving,
    );
    expect(groupsIn({ ...a, hidden: true }, b)).toEqual({ g: { motion: spin, middle: [80, 10] } });
  });

  it("is not there when nothing of the group is drawn", () => {
    const { groups } = motionsOf(scene(member("a", 0, "g", { g: spin }, { hidden: true })));
    expect(groups.size).toBe(0);
  });

  it("is one for each place when groups in two groups have the same id", () => {
    const h = { h: spin };
    expect(groupsIn(member("a", 0, "x/h", h), member("b", 100, "y/h", h))).toEqual({
      "x/h": { motion: spin, middle: [20, 10] },
      "y/h": { motion: spin, middle: [120, 10] },
    });
  });

  it("counts for how long the drawing plays", () => {
    const of = (groupMotion: ShapeMotion) =>
      lengthOf(scene(member("a", 0, "g", { g: groupMotion }, { motion: blink })));
    expect(of({ ...spin, delay: 1 })).toEqual({ seconds: 5, endless: false });
    expect(of({ ...spin, repeat: "loop" })).toEqual({ seconds: 1, endless: true });
  });

  it("is played alone with the id of the group, and a shape with that id goes first", () => {
    const a = member("a", 0, "g/h", { g: spin, h: slide }, { motion: blink });
    const only = (id: string, ...more: Shape[]) => {
      const { shapes, groups } = motionsOf(scene(a, ...more), id);
      return [...shapes.keys(), ...groups.keys()];
    };
    expect(only("g")).toEqual(["g"]);
    expect(only("h")).toEqual(["g/h"]);
    expect(only("a")).toEqual(["a"]);
    expect(only("nobody")).toEqual([]);
    expect(only("h", box(blink, { id: "h" }))).toEqual(["h"]);
    expect(secondsOfOneRound(motionsOf(scene(a), "h"))).toBe(2);
  });

  it("makes the box of the way of a shape, with those of the groups around it, the innermost first", () => {
    const a = member("a", 0, "g/h", { g: { type: "scale", scale: 2, duration: 1 }, h: slide });
    const all = scene(a, member("b", 60, "g"));
    const [grow, move] = movingAround(a, motionsOf(all)) as [Moving, Moving];
    expect(grow.middle).toEqual([50, 10]);
    expect(boundsOfMotion(a, grow, move)).toEqual({ x: -50, y: -10, width: 140, height: 40 });
    const shrink = { ...grow, motion: { type: "scale", scale: 0.5, duration: 1 } } as const;
    expect(boundsOfMotion(a, shrink)).toEqual({ x: 0, y: 0, width: 45, height: 20 });
  });
});
