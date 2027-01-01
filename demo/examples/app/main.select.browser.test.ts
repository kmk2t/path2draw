import { describe, expect, it } from "vitest";
import {
  CURVE,
  FILLED,
  IN_RECT,
  INK,
  MIDDLE_OF_CURVE,
  NOWHERE,
  RECT,
  selectApp,
  type XY,
} from "../../testing/select-app.ts";

const curve = { id: "a", d: CURVE, style: INK };
const second = { id: "b", d: "M500 300l60 40l40 -60", style: INK };
const third = { id: "c", d: "M650 300l60 40l40 -60", style: INK };
const fourth = { id: "e", d: "M100 400l60 40l40 -60", style: INK };
const ON_SECOND: XY = [560, 340];
const ON_FOURTH: XY = [160, 440];

describe.each(["mouse", "touch"] as const)("the select tool with a %s", (who) => {
  it("selects, moves, edits a point and selects others, without another tool", () => {
    const t = selectApp([curve, second, third, fourth], {}, who);
    const { drawing } = t;
    t.press(MIDDLE_OF_CURVE);
    expect(t.selected()).toEqual(["a"]);
    expect(t.stage()).toBe("whole");
    t.drag(MIDDLE_OF_CURVE, [240, 130]);
    expect(t.movedBy("a")).toEqual([20, 30]);
    t.pressTwice([240, 130]);
    expect(t.stage()).toBe("points");
    t.drag([240, 130], [240, 200]);
    const { d } = t.shape("a");
    expect(d).not.toBe(CURVE);
    expect(t.movedBy("a")).toEqual([20, 30]);
    t.drag([470, 250], [780, 370]);
    expect(t.selected()).toEqual(["b", "c"]);
    expect(t.app.tool).toBe("select");
    if (who === "mouse") {
      t.press(ON_FOURTH, { shiftKey: true });
      expect(t.selected()).toEqual(["b", "c", "e"]);
    }
    t.drag(ON_SECOND, [540, 390]);
    const others = t.selected();
    expect(others.map(t.movedBy)).toEqual(others.map(() => [-20, 50]));
    expect(t.shape("a").d).toBe(d);

    drawing.undo();
    expect(others.map(t.movedBy)).toEqual(others.map(() => [0, 0]));
    expect(t.shape("a").d).toBe(d);
    drawing.undo();
    expect(t.shape("a").d).toBe(CURVE);
    expect(t.movedBy("a")).toEqual([20, 30]);
    drawing.undo();
    expect(t.movedBy("a")).toEqual([0, 0]);
  });

  describe("beside a hidden corner of the shape whose points show", () => {
    const near = { id: "n", d: "M350 40h60v-20", style: INK };
    const ON_NEAR: XY = [354, 40];
    const editing = () => {
      const t = selectApp([curve, second, near], {}, who);
      t.pressTwice(MIDDLE_OF_CURVE);
      expect(t.stage()).toBe("points");
      return t;
    };

    it("draws a frame from nothing", () => {
      const t = editing();
      t.drag([354, 60], ON_SECOND);
      expect(t.selected()).toEqual(["b"]);
      expect(t.shape("a")).toMatchObject({ d: CURVE });
      expect(t.shape("a").transform).toBeUndefined();
    });

    it("selects and drags another shape", () => {
      const pressed = editing();
      pressed.press(ON_NEAR);
      expect([pressed.selected(), pressed.stage()]).toEqual([["n"], "whole"]);

      const dragged = editing();
      dragged.drag(ON_NEAR, [394, 90]);
      expect(dragged.selected()).toEqual(["n"]);
      expect(dragged.movedBy("n")).toEqual([40, 50]);
      expect(dragged.shape("a").transform).toBeUndefined();
    });

    it("adds another shape with Shift", () => {
      const t = editing();
      t.press(ON_NEAR, { shiftKey: true });
      expect(t.selected().sort()).toEqual(["a", "n"]);
      expect(t.shape("a").transform).toBeUndefined();
    });
  });

  it("goes back from the points to the whole shape, then to no selection", () => {
    const t = selectApp([curve], {}, who);
    t.pressTwice(MIDDLE_OF_CURVE);
    expect(t.stage()).toBe("points");
    t.press(NOWHERE);
    expect(t.selected()).toEqual(["a"]);
    expect(t.stage()).toBe("whole");
    t.drag(MIDDLE_OF_CURVE, [220, 140]);
    expect(t.shape("a").d).toBe(CURVE);
    expect(t.movedBy("a")).toEqual([0, 40]);
    t.press(NOWHERE);
    expect(t.selected()).toEqual([]);
    expect(t.stage()).toBe("none");
  });

  it("moves nothing when the hand shakes by 3 px in a double press", () => {
    const t = selectApp([curve], {}, who);
    const [x, y] = MIDDLE_OF_CURVE;
    const { left, width } = t.canvas.getBoundingClientRect();
    const origin = t.drawing.pointOf({ clientX: left, clientY: 0 }).x;
    const perPx = (t.drawing.pointOf({ clientX: left + width, clientY: 0 }).x - origin) / width;
    const shaken: XY = [x + 3 * perPx, y];
    t.down(MIDDLE_OF_CURVE);
    t.fire("pointermove", shaken);
    t.fire("pointerup", shaken);
    t.pressSoonAfter(MIDDLE_OF_CURVE);
    expect(t.stage()).toBe("points");
    expect(t.shape("a").d).toBe(CURVE);
    expect(t.movedBy("a")).toEqual([0, 0]);
  });

  it("edits the points when one of several is pressed and pressed again", () => {
    const t = selectApp([curve, second], {}, who);
    t.drawing.select(["a", "b"]);
    t.press(MIDDLE_OF_CURVE);
    expect(t.selected()).toEqual(["a"]);
    expect(t.stage()).toBe("whole");
    t.pressSoonAfter(MIDDLE_OF_CURVE);
    expect(t.selected()).toEqual(["a"]);
    expect(t.stage()).toBe("points");
  });

  it("opens the text field of a text", () => {
    const text = { value: "cat", size: 40, family: "sans-serif" } as const;
    const t = selectApp(
      [
        {
          id: "t",
          d: "M0 0H70V48H0Z",
          text,
          style: { fillStyle: "#111" },
          transform: [1, 0, 0, 1, 300, 300],
        },
      ],
      {},
      who,
    );
    t.press([320, 325]);
    expect(t.selected()).toEqual(["t"]);
    expect(t.field()).toBeNull();
    t.pressSoonAfter([320, 325]);
    expect(t.field()?.value).toBe("cat");
  });

  it.each([
    ["straight line", "M100 100L400 200", [250, 150]],
    ["pen line", CURVE, MIDDLE_OF_CURVE],
  ] as const)("adds and removes no point when a selected %s is pressed 3 times", (_, d, at) => {
    const t = selectApp([{ id: "l", d, style: INK }], {}, who);
    t.drawing.select(["l"]);
    t.pressTwice(at);
    t.pressSoonAfter(at);
    expect(t.stage()).toBe("points");
    expect(t.shape("l").d).toBe(d);
  });

  it.each([
    ["rectangle", RECT, IN_RECT, [300, 200]],
    ["ellipse", "M100 150A100 50 0 0 1 300 150A100 50 0 0 1 100 150Z", [200, 150], [300, 200]],
    [
      "rounded rectangle",
      "M120 100H280A20 20 0 0 1 300 120V180A20 20 0 0 1 280 200H120A20 20 0 0 1 100 180V120A20 20 0 0 1 120 100Z",
      IN_RECT,
      [300, 200],
    ],
    ["straight line", "M100 100L400 200", [250, 150], [400, 200]],
  ] as const)("resizes a %s in proportion by its corners after one press", (_, d, at, corner) => {
    const t = selectApp([{ id: "r", d, style: FILLED }], {}, who);
    t.press(at);
    expect(t.marks()).toMatchObject({ dots: 0, corners: 4, rotates: 1, framed: true });
    t.drag(corner, [corner[0] * 1.3, corner[1] * 1.3]);
    const [a, b, c, scaleY] = t.shape("r").transform ?? [];
    expect(a).toBeGreaterThan(1.15);
    expect(scaleY).toBeCloseTo(a as number, 5);
    expect([b, c]).toEqual([0, 0]);
    expect(t.shape("r").d).toBe(d);
  });

  it.each([
    ["rectangle", RECT],
    ["ellipse", "M100 150A100 50 0 0 1 300 150A100 50 0 0 1 100 150Z"],
  ])("stretches a %s sideways by the point of its side after a double press", (_, d) => {
    const t = selectApp([{ id: "r", d, style: { fillStyle: "#cccccc" } }], {}, who);
    t.pressTwice([200, 170]);
    expect(t.marks()).toMatchObject({ corners: 0, framed: true });
    t.drag([300, 150], [360, 150]);
    const { width, height } = t.drawing.selection.bounds as DOMRectReadOnly;
    expect([Math.round(width), Math.round(height)]).toEqual([260, 100]);
  });

  it("changes the radius of a rounded rectangle after a double press", () => {
    const rounded = (r: number) =>
      `M${100 + r} 100H${300 - r}A${r} ${r} 0 0 1 300 ${100 + r}V${200 - r}A${r} ${r} 0 0 1 ${300 - r} 200H${100 + r}A${r} ${r} 0 0 1 100 ${200 - r}V${100 + r}A${r} ${r} 0 0 1 ${100 + r} 100Z`;
    const t = selectApp([{ id: "r", d: rounded(30), style: FILLED }], {}, who);
    t.pressTwice([200, 150]);
    const { width, height } = t.drawing.selection.bounds as DOMRectReadOnly;
    t.drag([130, 130], [140, 140]);
    expect(t.shape("r").d).not.toBe(rounded(30));
    const after = t.drawing.selection.bounds as DOMRectReadOnly;
    expect(after.width).toBeCloseTo(width, 3);
    expect(after.height).toBeCloseTo(height, 3);
    expect(t.movedBy("r")).toEqual([0, 0]);
  });

  it("moves only the end of a straight line after a double press", () => {
    const t = selectApp([{ id: "l", d: "M100 100L400 200", style: INK }], {}, who);
    t.pressTwice([250, 150]);
    expect(t.marks()).toMatchObject({ dots: 2, corners: 0, rotates: 0, framed: false });
    t.drag([400, 200], [400, 300]);
    const { x, y, width, height } = t.drawing.selection.bounds as DOMRectReadOnly;
    const lineWidth = INK.lineWidth as number;
    expect(x + width).toBeGreaterThanOrEqual(400);
    expect(y).toBeGreaterThan(100 - lineWidth);
    expect(height).toBeGreaterThanOrEqual(200);
    expect(height).toBeLessThan(200 + 2 * lineWidth);
    expect(t.movedBy("l")).toEqual([0, 0]);
  });

  it("keeps a rectangle a rectangle when its line is pressed twice while its points show", () => {
    const t = selectApp([{ id: "r", d: RECT, style: FILLED }], {}, who);
    t.pressTwice(IN_RECT);
    for (const at of [[150, 100], IN_RECT] as const) t.pressTwice(at);
    expect(t.stage()).toBe("points");
    expect(t.shape("r").d).toBe(RECT);
  });

  it("moves a small rectangle by its inside", () => {
    const t = selectApp([{ id: "r", d: "M100 100H118V118H100Z", style: FILLED }], {}, who);
    t.press([109, 109]);
    t.drag([109, 109], [209, 109]);
    expect(t.movedBy("r")).toEqual([100, 0]);
    expect(t.shape("r").d).toBe("M100 100H118V118H100Z");
  });

  it("forgets the chosen point when the points are left and shown again", () => {
    const t = selectApp([curve], {}, who);
    t.pressTwice(MIDDLE_OF_CURVE);
    t.press(MIDDLE_OF_CURVE);
    expect(t.marks().chosen).toBeGreaterThan(0);
    t.press(NOWHERE);
    t.pressTwice(MIDDLE_OF_CURVE);
    expect(t.stage()).toBe("points");
    expect(t.marks().chosen).toBe(0);
  });
});

it("adds a shape pressed with Shift while the points of another show", () => {
  const t = selectApp([curve, second]);
  t.pressTwice(MIDDLE_OF_CURVE);
  t.press(ON_SECOND, { shiftKey: true });
  expect(t.selected()).toEqual(["a", "b"]);
  expect(t.stage()).toBe("whole");
});

describe("two fingers with the select tool", () => {
  const rect = { id: "r", d: RECT, style: FILLED };
  const inside = { id: "in", d: "M180 130H220V170H180Z", style: { fillStyle: "#c00" } };

  it("zoom the view and keep the points while they show", () => {
    const t = selectApp([curve], {}, "touch");
    t.pressTwice(MIDDLE_OF_CURVE);
    t.pinch([[200, 300]], [300, 300], 60);
    expect(t.drawing.view.zoom).toBeGreaterThan(1.2);
    expect(t.selected()).toEqual(["a"]);
    expect(t.stage()).toBe("points");
    expect(t.shape("a").d).toBe(CURVE);
    expect(t.movedBy("a")).toEqual([0, 0]);
  });

  it.each([
    ["is on another shape inside the frame", [[200, 150]]],
    [
      "has moved from a blank place",
      [
        [400, 400],
        [440, 440],
      ],
    ],
    [
      "has dragged another shape",
      [
        [200, 150],
        [240, 190],
      ],
    ],
  ] as [string, XY[]][])("do the same when the first %s", (_, first) => {
    const t = selectApp([rect, inside], {}, "touch");
    t.pressTwice([150, 180]);
    expect([t.selected(), t.stage()]).toEqual([["r"], "points"]);
    t.pinch(first, [500, 300], 60);
    expect(t.drawing.view.zoom).toBeGreaterThan(1.1);
    expect([t.selected(), t.stage()]).toEqual([["r"], "points"]);
    expect([t.movedBy("r"), t.movedBy("in")]).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });

  it("resize the shape while the whole of it is selected", () => {
    const t = selectApp([rect], {}, "touch");
    t.press(IN_RECT);
    t.pinch([[150, 150]], [250, 150], 60);
    expect(t.drawing.view.zoom).toBe(1);
    expect(t.shape("r").transform?.[0]).toBeGreaterThan(1.2);
  });
});

describe.each(["mouse", "touch"] as const)("the select tool on groups with a %s", (who) => {
  const inGroups = (...groups: string[]) => ({ groups });
  const character = [
    { ...curve, ...inGroups("body", "eye") },
    { ...second, ...inGroups("body", "eye") },
    { ...third, ...inGroups("body") },
    fourth,
  ];

  it("goes in by double presses: the whole, the group inside, the line, its points", () => {
    const t = selectApp(character, {}, who);
    t.press(MIDDLE_OF_CURVE);
    expect([t.selected(), t.stage()]).toEqual([["a", "b", "c"], "whole"]);
    t.pressSoonAfter(MIDDLE_OF_CURVE);
    expect([t.selected(), t.stage()]).toEqual([["a", "b"], "whole"]);
    t.pressTwice(MIDDLE_OF_CURVE);
    expect([t.selected(), t.stage()]).toEqual([["a"], "whole"]);
    t.pressTwice(MIDDLE_OF_CURVE);
    expect([t.selected(), t.stage()]).toEqual([["a"], "points"]);
    expect(t.shape("a").d).toBe(CURVE);
    t.press(ON_SECOND);
    expect([t.selected(), t.stage()]).toEqual([["b"], "whole"]);
    expect(t.shape("a")).toMatchObject({ d: CURVE });
    expect(["a", "b", "c", "e"].map(t.movedBy)).toEqual(Array(4).fill([0, 0]));
  });

  it("goes in when the other shapes of the group are hidden", () => {
    const t = selectApp(
      [character[0] ?? curve, { ...third, groups: ["body"], hidden: true }],
      {},
      who,
    );
    t.press(MIDDLE_OF_CURVE);
    expect([t.selected(), t.stage()]).toEqual([["a"], "whole"]);
    t.pressSoonAfter(MIDDLE_OF_CURVE);
    expect([t.selected(), t.stage()]).toEqual([["a"], "points"]);
  });

  it("moves the whole group, with a locked shape of it", () => {
    const t = selectApp(
      character.map((shape) => (shape.id === "c" ? { ...shape, locked: true } : shape)),
      {},
      who,
    );
    t.drag(MIDDLE_OF_CURVE, [240, 130]);
    expect(t.selected()).toEqual(["a", "b"]);
    expect(["a", "b", "c", "e"].map(t.movedBy)).toEqual([
      [20, 30],
      [20, 30],
      [20, 30],
      [0, 0],
    ]);
  });
});

describe("two fingers on a group with the select tool", () => {
  it("resize it with its hidden shape", () => {
    const groups = ["body"];
    const t = selectApp(
      [
        { id: "a", d: "M100 100H500V400H100Z", style: FILLED, groups },
        { id: "b", d: "M200 200H300V300H200Z", style: FILLED, groups, hidden: true },
      ],
      {},
      "touch",
    );
    t.press([300, 250]);
    t.pinch([[250, 250]], [350, 250], 30);
    const [a, b] = ["a", "b"].map((id) => t.shape(id).transform);
    expect(a?.[0]).toBeGreaterThan(1.1);
    expect(b).toEqual(a);
  });
});
// 時間を測るための一時的な行
