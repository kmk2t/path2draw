import { describe, expect, it } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";
import type { ShapeAlignment, ShapeUpdate } from "../publicInterface.ts";
import { alignShapes } from "./align.ts";
import type { Drawing } from "./attach.ts";
import { draw } from "./attach.ts";
import { freezeShapes } from "./internals.ts";

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const FILLED = { fillStyle: "#36c" };

const box = (
  id: string,
  [x, y, width, height]: readonly [number, number, number, number],
  more: Partial<ShapeUpdate> = {},
): ShapeUpdate => ({
  id,
  d: `M${x} ${y}h${width}v${height}h${-width}Z`,
  style: FILLED,
  ...more,
});

const THREE = [
  box("a", [100, 50, 40, 40]),
  box("b", [300, 200, 80, 20]),
  box("c", [170, 400, 20, 100]),
];

function open(shapes: ShapeUpdate[] = THREE): Drawing {
  const drawing = draw(fakeCanvas());
  drawing.update(shapes);
  return drawing;
}

const moved = (drawing: Drawing) =>
  Object.fromEntries(
    drawing.shapes.flatMap(({ id, transform }) =>
      transform ? [[id, [transform[4], transform[5]].map((n) => Math.round(n * 1e6) / 1e6)]] : [],
    ),
  );

function movedBy(shapes: ShapeUpdate[], ids: readonly string[], alignment: ShapeAlignment) {
  const drawing = open(shapes);
  alignShapes(drawing, ids, alignment);
  return moved(drawing);
}

describe("alignShapes", () => {
  it.each([
    ["left", { b: [-200, 0], c: [-70, 0] }],
    ["center", { a: [120, 0], b: [-100, 0], c: [60, 0] }],
    ["right", { a: [240, 0], c: [190, 0] }],
    ["top", { b: [0, -150], c: [0, -350] }],
    ["middle", { a: [0, 205], b: [0, 65], c: [0, -175] }],
    ["bottom", { a: [0, 410], b: [0, 280] }],
    ["spaceHorizontally", { c: [40, 0] }],
    ["spaceVertically", { b: [0, 35] }],
  ] as const)("%s", (alignment, expected) => {
    const drawing = open();
    expect(alignShapes(drawing, ["a", "b", "c"], alignment)).toEqual(Object.keys(expected));
    expect(moved(drawing)).toEqual(expected);
  });

  it("makes the gaps equal from the order of the shapes on the drawing, not of the ids", () => {
    const row = [
      box("last", [500, 0, 50, 10]),
      box("third", [90, 0, 30, 10]),
      box("first", [0, 0, 50, 10]),
      box("second", [60, 0, 70, 10]),
    ];
    const ids = ["last", "third", "first", "second"];
    expect(movedBy(row, ids, "spaceHorizontally")).toEqual({
      second: [106.666667, 0],
      third: [263.333333, 0],
    });
  });

  it("overlaps by equal amounts the shapes that do not fit between the first and the last", () => {
    const tight = [box("a", [0, 0, 50, 10]), box("b", [10, 0, 60, 10]), box("c", [60, 0, 50, 10])];
    expect(movedBy(tight, ["a", "b", "c"], "spaceHorizontally")).toEqual({ b: [15, 0] });
  });

  it("keeps the shape that reaches the farthest, also when it covers the others", () => {
    const covered = [
      box("wide", [0, 0, 300, 10]),
      box("b", [20, 0, 20, 10]),
      box("c", [200, 0, 20, 10]),
    ];
    const by = movedBy(covered, ["wide", "b", "c"], "spaceHorizontally");
    expect(Object.keys(by)).toEqual(["b"]);
  });
});

describe("the edges that alignShapes lines up", () => {
  it("have the width of the line in them", () => {
    const shapes = [
      box("thick", [100, 0, 40, 40], { style: { strokeStyle: "#111", lineWidth: 20 } }),
      box("plain", [200, 100, 40, 40]),
    ];
    expect(movedBy(shapes, ["thick", "plain"], "left")).toEqual({ plain: [-110, 0] });
  });

  it("are those of the upright box around a turned shape", () => {
    const quarterTurn = [0, 1, -1, 0, 0, 0] as const;
    const shapes = [
      box("turned", [100, -300, 80, 20], { transform: quarterTurn }),
      box("plain", [50, 0, 40, 40]),
    ];
    const drawing = open(shapes);
    alignShapes(drawing, ["turned", "plain"], "left");
    const [turned] = drawing.getByIds(["turned"]);
    expect(turned?.transform?.map((n) => Math.round(n))).toEqual([0, 1, -1, 0, -230, 0]);
  });

  it("are those of the frame of a text and of an image", () => {
    const shapes = [
      box("text", [0, 0, 60, 24], {
        text: { value: "Hello", size: 20, family: "sans-serif" },
        transform: [1, 0, 0, 1, 40, 10],
      }),
      box("image", [0, 0, 60, 60], {
        style: {},
        image: { src: PIXEL, width: 60, height: 60 },
        transform: [2, 0, 0, 2, 200, 100],
      }),
    ];
    expect(movedBy(shapes, ["text", "image"], "right")).toEqual({
      text: [260, 10],
      image: [200, 100],
    });
    expect(movedBy(shapes, ["text", "image"], "bottom")).toEqual({
      text: [40, 196],
      image: [200, 100],
    });
  });
});

describe("alignShapes and groups", () => {
  const inPair = { groups: ["pair"] };
  const GROUPED = [
    box("p1", [200, 0, 20, 20], inPair),
    box("p2", [260, 50, 40, 20], inPair),
    box("lone", [50, 100, 30, 30]),
  ];

  it.each([
    ["by its id", ["pair", "lone"]],
    ["by its shapes", ["p1", "p2", "lone"]],
  ])("move a group given %s as one", (_, ids) => {
    expect(movedBy(GROUPED, ids, "left")).toEqual({ p1: [-150, 0], p2: [-150, 0] });
  });

  it("count a group as one", () => {
    expect(movedBy(GROUPED, ["pair"], "left")).toEqual({});
    expect(movedBy(GROUPED, ["pair", "lone"], "spaceVertically")).toEqual({});
  });

  it("line up the shapes that are only a part of a group, and the groups in it", () => {
    const shapes = [
      box("e1", [100, 0, 10, 10], { groups: ["face", "eyes"] }),
      box("e2", [140, 0, 10, 10], { groups: ["face", "eyes"] }),
      box("e3", [180, 0, 10, 10], { groups: ["face", "eyes"] }),
      box("mouth", [60, 50, 50, 10], { groups: ["face"] }),
      box("head", [0, 0, 300, 300], { groups: ["face"] }),
    ];
    expect(movedBy(shapes, ["e1", "e2"], "left")).toEqual({ e2: [-40, 0] });
    expect(movedBy(shapes, ["eyes", "mouth"], "left")).toEqual({
      e1: [-40, 0],
      e2: [-40, 0],
      e3: [-40, 0],
    });
  });

  it("move the hidden and locked shapes of a whole group with it, but do not look at their edges", () => {
    const shapes = [
      ...GROUPED,
      box("hidden", [0, 0, 10, 10], { ...inPair, hidden: true }),
      box("locked", [900, 0, 10, 10], { ...inPair, locked: true }),
    ];
    const by = [-150, 0];
    expect(movedBy(shapes, ["p1", "p2", "lone"], "left")).toEqual({
      p1: by,
      p2: by,
      hidden: by,
      locked: by,
    });
  });
});

describe("what alignShapes leaves alone", () => {
  it("hidden and locked shapes, which do not count", () => {
    const shapes = [
      ...THREE,
      box("hidden", [0, 0, 10, 10], { hidden: true }),
      box("locked", [900, 0, 10, 10], { locked: true }),
    ];
    const all = shapes.map(({ id }) => id as string);
    expect(movedBy(shapes, all, "left")).toEqual({ b: [-200, 0], c: [-70, 0] });
    expect(movedBy(shapes, ["a", "hidden"], "left")).toEqual({});
    expect(movedBy(shapes, ["a", "b", "locked"], "spaceHorizontally")).toEqual({});
  });

  it("a shape that someone else is changing, and its group", () => {
    const pair = { groups: ["pair"] };
    const drawing = open([
      ...THREE,
      box("p1", [0, 0, 10, 10], pair),
      box("p2", [20, 0, 10, 10], pair),
    ]);
    freezeShapes(drawing, ["p1"]);
    alignShapes(drawing, ["a", "b", "pair"], "left");
    expect(moved(drawing)).toEqual({ b: [-200, 0] });
  });

  it("too few shapes, and ids that are not there", () => {
    const drawing = open();
    for (const ids of [[], ["a"], ["a", "a"], ["a", "gone"]]) {
      expect(alignShapes(drawing, ids, "left")).toEqual([]);
    }
    expect(alignShapes(drawing, ["a", "c"], "spaceVertically")).toEqual([]);
    expect(moved(drawing)).toEqual({});
  });

  it("everything but the transform", () => {
    const motion = { type: "rotate", turns: 1, duration: 1 } as const;
    const drawing = open(THREE.map((shape) => ({ ...shape, motion })));
    const [before] = drawing.getByIds(["b"]);
    alignShapes(drawing, ["a", "b"], "left");
    const [after] = drawing.getByIds(["b"]);
    expect(after).toEqual({ ...before, transform: [1, 0, 0, 1, -200, 0] });
  });

  it("a destroyed drawing", () => {
    const drawing = open();
    drawing.destroy();
    expect(alignShapes(drawing, ["a", "b"], "left")).toEqual([]);
  });
});

describe("the history", () => {
  const counted = (drawing: Drawing, act: () => void) => {
    let changes = 0;
    const stop = drawing.onChange(() => changes++);
    act();
    stop();
    return changes;
  };

  it.each(["left", "middle", "spaceVertically"] as const)(
    "gets one step for %s, and none when it is in place",
    (alignment) => {
      const drawing = open();
      const before = drawing.shapes;
      const align = () => alignShapes(drawing, ["a", "b", "c"], alignment);
      expect(counted(drawing, align)).toBe(1);
      expect(counted(drawing, align)).toBe(0);
      drawing.undo();
      expect(drawing.shapes).toEqual(before);
      drawing.undo();
      expect(drawing.shapes).toEqual([]);
    },
  );

  it("gets no step for shapes that fractions put a rounding error apart", () => {
    const drawing = open([
      box("a", [0.1, 0, 0.7, 10], { transform: [1.1, 0, 0, 1.1, 0.3, 0] }),
      box("b", [33.3, 20, 0.9, 10], { transform: [0.7, 0, 0, 0.7, 0.1, 0] }),
      box("c", [77.7, 50, 1.3, 10]),
    ]);
    const ids = ["a", "b", "c"];
    for (const alignment of ["center", "spaceVertically", "right"] as const) {
      alignShapes(drawing, ids, alignment);
      expect(counted(drawing, () => alignShapes(drawing, ids, alignment))).toBe(0);
    }
  });
});

it("alignShapes throws a TypeError for ids or an alignment that it does not take", () => {
  const drawing = open();
  for (const ids of ["a", [1], undefined]) {
    expect(() => alignShapes(drawing, ids as never, "left")).toThrow(TypeError);
  }
  for (const alignment of ["justify", "toString", undefined]) {
    expect(() => alignShapes(drawing, ["a", "b"], alignment as never)).toThrow(TypeError);
  }
});
