import type { ShapeData } from "path2draw";
import { describe, expect, it } from "vitest";
import { press as pressKey } from "../../testing/app-layers-mount.ts";
import { FILLED, INK, NOWHERE, selectApp, type Who, type XY } from "../../testing/select-app.ts";

function open(shapes: Parameters<typeof selectApp>[0], who: Who = "mouse") {
  const t = selectApp(shapes, {}, who);
  const bar = t.root.querySelector<HTMLElement>(".p2d-selection") as HTMLElement;
  const shown = () =>
    bar.checkVisibility()
      ? [...bar.querySelectorAll("button")].filter((b) => !b.hidden).map((b) => b.textContent)
      : [];
  const button = (name: string) =>
    t.root.querySelector<HTMLButtonElement>(
      `button[aria-label="${name}"]:not([hidden])`,
    ) as HTMLButtonElement;
  const click = (name: string) => button(name).click();
  const key = (name: string, init: KeyboardEventInit = {}) => pressKey(t.root, name, init);
  const at = (id: string, [x, y]: XY): XY => {
    const point = new DOMMatrix(t.shape(id).transform?.slice()).transformPoint({ x, y });
    return [point.x, point.y];
  };
  const corner = (): { from: XY; to(factor: number): XY } => {
    const box = t.drawing.selection.bounds;
    if (!box) throw new Error("nothing is selected");
    return {
      from: [box.right, box.bottom],
      to: (factor) => [box.x + box.width * factor, box.y + box.height * factor],
    };
  };
  const groupsOf = (id: string) => t.shape(id).groups ?? [];
  const snapshot = (): ShapeData[] => structuredClone([...t.drawing.shapes]);
  return { ...t, bar, shown, button, click, key, at, corner, groupsOf, snapshot };
}

type Board = ReturnType<typeof open>;

const actionsWith = (t: Board, who: Who) =>
  who === "mouse"
    ? {
        group: () => t.key("g", { ctrlKey: true }),
        duplicate: () => t.key("d", { ctrlKey: true }),
        addOrTakeOut: (where: XY) => t.press(where, { shiftKey: true }),
        undo: () => t.key("z", { ctrlKey: true }),
      }
    : {
        group: () => t.click("Group"),
        duplicate: () => t.click("Duplicate"),
        addOrTakeOut: (where: XY) => {
          t.click("Select more");
          t.press(where);
          t.click("Select more");
        },
        undo: () => t.click("Undo"),
      };

const WHITE_L: XY = [130, 140];
const PUPIL_L: XY = [155, 165];
const WHITE_R: XY = [210, 140];
const PUPIL_R: XY = [235, 165];
const ON_BODY: XY = [100, 260];
const character = [
  { id: "body", d: "M100 80H300V400H100Z", style: INK },
  { id: "wl", d: "M130 140h60v60h-60Z", style: INK },
  { id: "pl", d: "M155 165h10v10h-10Z", style: INK },
  { id: "wr", d: "M210 140h60v60h-60Z", style: INK },
  { id: "pr", d: "M235 165h10v10h-10Z", style: INK },
  { id: "mouth", d: "M160 300q40 40 80 0", style: INK },
];

describe.each(["mouse", "touch"] as const)("three scenes with a %s, all with Select", (who) => {
  it("groups a handwritten word, makes it bigger and copies it", () => {
    const t = open([{ id: "n", d: "M330 120h30v30h-30Z", style: FILLED }], who);
    const act = actionsWith(t, who);
    t.app.tool = "pen";
    t.drag([100, 100], [140, 180]);
    t.drag([160, 110], [200, 170]);
    t.drag([220, 100], [260, 180]);
    const word = t.drawing.shapes.slice(1).map((shape) => shape.id);
    t.app.tool = "select";

    t.drag([60, 60], [345, 230]);
    expect(t.selected()).toHaveLength(4);
    act.addOrTakeOut([330, 135]);
    expect([...t.selected()].sort()).toEqual([...word].sort());
    const before = t.snapshot();

    act.group();
    expect(new Set(word.map((id) => t.groupsOf(id).join())).size).toBe(1);
    expect(t.shown()).toContain("Ungroup");

    const { from, to } = t.corner();
    t.drag(from, to(1.5));
    const bigger = word.map((id) => t.shape(id).transform?.[0]);
    expect(bigger[0]).toBeGreaterThan(1.3);
    expect(new Set(bigger).size).toBe(1);

    act.duplicate();
    const copies = t.selected();
    expect(copies).toHaveLength(3);
    expect(t.drawing.shapes).toHaveLength(7);
    const [copy] = copies as [string];
    expect(t.groupsOf(copy)).not.toEqual(t.groupsOf(word[0] as string));

    const start = t.at(copy, [100, 100]);
    const originals = word.map(t.shape);
    t.drag(start, [start[0] + 200, start[1] + 200]);
    expect(t.selected()).toEqual(copies);
    expect(word.map(t.shape)).toEqual(originals);

    for (let i = 0; i < 4; i++) act.undo();
    expect(t.drawing.shapes).toEqual(before);
  });

  it("groups a character and its eyes, copies it and changes one eye of the copy", () => {
    const t = open(character, who);
    const act = actionsWith(t, who);
    const before = t.snapshot();

    for (const [white, pupil, ids] of [
      [WHITE_L, PUPIL_L, ["wl", "pl"]],
      [WHITE_R, PUPIL_R, ["wr", "pr"]],
    ] as const) {
      t.press(NOWHERE);
      t.press(white);
      act.addOrTakeOut(pupil);
      expect([...t.selected()].sort()).toEqual([...ids].sort());
      act.group();
    }
    t.press(NOWHERE);
    t.drag([60, 40], [340, 440]);
    act.group();
    expect(t.groupsOf("wl")).toHaveLength(2);
    expect(t.groupsOf("wl")[0]).toBe(t.groupsOf("body")[0]);

    const { from, to } = t.corner();
    t.drag(from, to(0.75));
    const first = character.map(({ id }) => t.shape(id));
    act.duplicate();
    const copyOfBody = t.selected().find((id) => t.groupsOf(id).length === 1) as string;
    const start = t.at(copyOfBody, ON_BODY);
    t.drag(start, [start[0] + 350, start[1]]);

    const copyIds = t.selected();
    expect(copyIds).toHaveLength(6);
    const [, white, pupil] = [...t.drawing.shapes]
      .filter((shape) => copyIds.includes(shape.id))
      .map((shape) => shape.id) as [string, string, string];
    expect(t.groupsOf(white)).toHaveLength(2);
    expect(t.groupsOf(white)[0]).toBe(t.groupsOf(copyOfBody)[0]);
    expect(t.groupsOf(white)).not.toEqual(t.groupsOf("wl"));

    t.press(NOWHERE);
    t.pressTwice(t.at(white, WHITE_L));
    expect([...t.selected()].sort()).toEqual([white, pupil].sort());
    const eye = t.at(white, WHITE_L);
    t.drag(eye, [eye[0], eye[1] - 20]);
    expect([...t.selected()].sort()).toEqual([white, pupil].sort());
    t.pressTwice(t.at(white, WHITE_L));
    expect(t.selected()).toEqual([white]);
    t.pressTwice(t.at(white, WHITE_L));
    expect(t.stage()).toBe("points");
    const point = t.at(white, WHITE_L);
    const shape = t.shape(white);
    t.drag(point, [point[0] - 15, point[1] - 15]);
    expect(t.shape(white).d).not.toBe(shape.d);
    t.press(NOWHERE);
    expect([t.selected(), t.stage()]).toEqual([[white], "whole"]);
    t.press(NOWHERE);
    expect(t.selected()).toEqual([]);
    expect(character.map(({ id }) => t.shape(id))).toEqual(first);

    for (let i = 0; i < 7; i++) act.undo();
    expect(t.drawing.shapes).not.toEqual(before);
    act.undo();
    expect(t.drawing.shapes).toEqual(before);
  });

  it("moves one line, fixes a point of it, then moves several others", () => {
    const t = open(
      [
        { id: "a", d: "M100 100L200 150L300 100", style: INK },
        { id: "b", d: "M500 300l60 40l40 -60", style: INK },
        { id: "c", d: "M650 300l60 40l40 -60", style: INK },
        { id: "e", d: "M100 400l60 40l40 -60", style: INK },
      ],
      who,
    );
    const act = actionsWith(t, who);
    const before = t.snapshot();
    t.press([150, 125]);
    t.drag([150, 125], [170, 155]);
    expect(t.movedBy("a")).toEqual([20, 30]);
    t.pressTwice([170, 155]);
    expect(t.stage()).toBe("points");
    t.drag([220, 180], [220, 240]);
    const { d } = t.shape("a");
    t.drag([470, 250], [780, 370]);
    expect(t.selected()).toEqual(["b", "c"]);
    act.addOrTakeOut([160, 440]);
    expect(t.selected()).toEqual(["b", "c", "e"]);
    t.drag([560, 340], [540, 390]);
    expect(["b", "c", "e"].map(t.movedBy)).toEqual([
      [-20, 50],
      [-20, 50],
      [-20, 50],
    ]);
    expect(t.shape("a").d).toBe(d);
    for (let i = 0; i < 3; i++) act.undo();
    expect(t.drawing.shapes).toEqual(before);
  });
});

const grouped = (hideTheMouth = false) => {
  const t = open(character);
  t.drawing.group(["wl", "pl"]);
  t.drawing.group(character.map(({ id }) => id));
  if (hideTheMouth) t.drawing.update([{ id: "mouth", hidden: true }]);
  const whole = t.drawing.shapes.filter((s) => !s.hidden).map((s) => s.id);
  return { ...t, whole };
};

describe("Escape in a group", () => {
  it.each([false, true])("goes out one level at a time (mouth hidden: %s)", (hidden) => {
    const t = grouped(hidden);
    t.pressTwice(WHITE_L);
    expect([...t.selected()].sort()).toEqual(["pl", "wl"]);
    t.pressTwice(WHITE_L);
    expect(t.selected()).toEqual(["wl"]);
    t.pressTwice(WHITE_L);
    expect(t.stage()).toBe("points");

    expect(t.key("Escape").defaultPrevented).toBe(true);
    expect([t.selected(), t.stage()]).toEqual([["wl"], "whole"]);
    t.key("Escape");
    expect([...t.selected()].sort()).toEqual(["pl", "wl"]);
    t.key("Escape");
    expect(t.selected()).toEqual(t.whole);
    t.key("Escape");
    expect(t.selected()).toEqual([]);
  });

  it.each([false, true])("selects the whole group from two of it (mouth hidden: %s)", (hidden) => {
    const t = grouped(hidden);
    t.drawing.select(["body", "wr"]);
    t.key("Escape");
    expect(t.selected()).toEqual(t.whole);
    t.key("Escape");
    expect(t.selected()).toEqual([]);
  });
});

const left = { id: "a", d: "M100 100H200V200H100Z", style: FILLED };
const right = { id: "b", d: "M300 100H400V200H300Z", style: FILLED };
const below = { id: "c", d: "M100 300H200V400H100Z", style: FILLED };

/** The same for one shape and for several */
const ITEMS = [
  "Color",
  "Points",
  "Effects",
  "Align",
  "Group",
  "Duplicate",
  "Delete",
  "Select more",
];

describe("Group and Ungroup in the bar", () => {
  it("offers Group for two or more and Ungroup for one group, in one button", () => {
    const t = open([left, right]);
    t.press([150, 150]);
    expect(t.shown()).toEqual(ITEMS);
    expect(t.button("Group").disabled).toBe(true);
    t.drawing.select(["a", "b"]);
    expect(t.shown()).toEqual(ITEMS);
    const button = t.button("Group");
    expect(button.disabled).toBe(false);
    expect(t.button("Points").disabled).toBe(true);
    expect(button.title).toMatch(/^Group \((⌘G|Ctrl\+G)\)$/);
    button.focus();
    button.click();
    expect(t.shown()).toEqual(ITEMS.map((name) => (name === "Group" ? "Ungroup" : name)));
    expect(t.button("Ungroup")).toBe(button);
    expect(button.title).toMatch(/^Ungroup \((⌘⇧G|Ctrl\+Shift\+G)\)$/);
    expect(document.activeElement).toBe(button);
    button.click();
    expect(t.groupsOf("a")).toEqual([]);
    expect(t.button("Group")).toBe(button);
    expect(document.activeElement).toBe(button);
    t.drawing.select(["a"]);
    expect(document.activeElement).toBe(t.canvas);
  });

  it("can do neither for one shape of a group", () => {
    const t = open([left, right]);
    t.drawing.group(["a", "b"]);
    t.drawing.select(["a"]);
    expect(t.shown()).toEqual(ITEMS);
    expect(t.button("Group").disabled).toBe(true);
  });

  it("takes a group with one of its two shapes hidden for that shape", () => {
    const t = open([left, right]);
    t.drawing.group(["a", "b"]);
    t.drawing.update([{ id: "b", hidden: true }]);
    t.press([150, 150]);
    expect(t.shown()).toEqual(ITEMS);
    expect(t.button("Group").disabled).toBe(true);
    t.pressTwice([150, 150]);
    expect(t.stage()).toBe("points");
  });

  it.each([
    ["en", "the font of the tests", "normal"],
    ["ja", "the font of the tests", "normal"],
    ["en", "a wider font", "0.12em"],
    ["en", "a much wider font", "0.5em"],
    ["ja", "a much wider font", "0.5em"],
  ] as const)(
    "fits on a narrow phone, in as few lines as the buttons need, %s in %s",
    (lang, _, letterSpacing) => {
      const t = selectApp([left, right, below], { lang });
      const container = t.root.parentElement as HTMLElement;
      const wider = document.createElement("style");
      wider.textContent = `.p2d-selection button { letter-spacing: ${letterSpacing} }`;
      container.append(wider);
      t.root.style.setProperty("--p2d-target", "44px");
      const bar = t.root.querySelector<HTMLElement>(".p2d-selection") as HTMLElement;
      const group = t.drawing.group(["a", "b"]) as string;
      for (const [width, ids, buttons, lines] of [
        [320, ["a"], 8, 2],
        [320, [group], 8, 2],
        [320, ["a", "c"], 8, 2],
        [390, ["a", "c"], 8, 1],
      ] as const) {
        container.style.width = `${width}px`;
        t.drawing.select([]);
        t.drawing.select(ids);
        const at = bar.getBoundingClientRect();
        const room = container.getBoundingClientRect();
        expect(at.left).toBeGreaterThanOrEqual(room.left);
        expect(at.right).toBeLessThanOrEqual(room.right);
        const boxes = [...bar.querySelectorAll("button")]
          .filter((b) => !b.hidden)
          .map((b) => b.getBoundingClientRect());
        expect(boxes).toHaveLength(buttons);
        expect(new Set(boxes.map((b) => b.top)).size).toBe(lines);
        for (const box of boxes) expect(box.width).toBeGreaterThanOrEqual(44);
      }
    },
  );

  it("names the details after the group", () => {
    const t = open([left, right, below]);
    const heading = () => t.root.querySelector(".p2d-inspector legend")?.textContent;
    t.drawing.select(["a", "b"]);
    expect(heading()).toBe("2 shapes selected");
    t.key("g", { ctrlKey: true });
    expect(heading()).toBe("Group");
    t.drawing.select(["a", "b", "c"]);
    expect(heading()).toBe("3 shapes selected");
  });
});

describe("the keys of groups", () => {
  it.each(["ctrlKey", "metaKey"] as const)("groups and ungroups with %s", (modifier) => {
    const t = open([left, right]);
    t.drawing.select(["a", "b"]);
    expect(t.key("g", { [modifier]: true }).defaultPrevented).toBe(true);
    expect(t.groupsOf("a")).toHaveLength(1);
    expect(t.key("G", { [modifier]: true, shiftKey: true }).defaultPrevented).toBe(true);
    expect(t.groupsOf("a")).toEqual([]);
  });

  it.each([false, true])(
    "are left to the browser with nothing selected (Shift: %s)",
    (shiftKey) => {
      const t = open([left, right]);
      expect(t.key("g", { ctrlKey: true, shiftKey }).defaultPrevented).toBe(false);
      t.drawing.select(["a", "b"]);
      const field = document.createElement("input");
      t.root.append(field);
      expect(pressKey(field, "g", { ctrlKey: true, shiftKey }).defaultPrevented).toBe(false);
      expect(t.groupsOf("a")).toEqual([]);
    },
  );
});

describe("the keys of a group leave alone what they cannot take", () => {
  it("Ctrl+Shift+G with one shape selected keeps its hidden group", () => {
    const t = open([left, right]);
    t.drawing.group(["a", "b"]);
    t.drawing.update([{ id: "b", hidden: true }]);
    t.drawing.select(["a"]);
    expect(t.key("G", { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(true);
    expect(t.groupsOf("a")).toHaveLength(1);
  });

  it.each(["ArrowRight", "]"])("%s during a drag keeps the drag", (name) => {
    const t = open([left, right]);
    t.press([150, 150]);
    t.down([150, 150]);
    t.fire("pointermove", [250, 150]);
    t.key(name);
    t.fire("pointerup", [250, 150]);
    expect(t.movedBy("a")).toEqual([100, 0]);
  });

  it("Escape with the tool edit clears the selection", () => {
    const t = selectApp([left, right], { tools: ["select", "edit"], tool: "edit" });
    t.drawing.group(["a", "b"]);
    t.drawing.select(["a"]);
    pressKey(t.root, "Escape");
    expect(t.selected()).toEqual([]);
  });
});

describe("the hidden and locked shapes of a group come along", () => {
  const withTheRest = () => {
    const t = open([left, right, below]);
    t.drawing.group(["a", "b", "c"]);
    t.drawing.update([
      { id: "b", hidden: true },
      { id: "c", locked: true },
    ]);
    t.press([150, 150]);
    expect(t.selected()).toEqual(["a"]);
    return t;
  };

  it("with the arrow keys", () => {
    const t = withTheRest();
    t.key("ArrowRight", { shiftKey: true });
    expect(["a", "b", "c"].map(t.movedBy)).toEqual([
      [10, 0],
      [10, 0],
      [10, 0],
    ]);
  });

  it("with ] and [", () => {
    const t = withTheRest();
    t.key("]");
    for (const id of ["a", "b", "c"]) expect(t.shape(id).transform?.[0]).toBeCloseTo(1.1);
    t.key("[");
    expect(t.shape("b").transform?.[0]).toBeCloseTo(1);
  });

  it.each(["Delete", "the button"])("with %s", (how) => {
    const t = withTheRest();
    if (how === "Delete") t.key("Delete");
    else t.click("Delete");
    expect(t.drawing.shapes).toEqual([]);
  });
});
// 時間を測るための一時的な行
