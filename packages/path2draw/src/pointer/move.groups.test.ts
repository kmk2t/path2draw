import { describe, expect, it, vi } from "vitest";
import { fakeStore, type Shape } from "../../testing/fake-store.ts";
import { canvasForSquares, mouseOn, type Square, square } from "../../testing/squares.ts";
import { toolOn, toolParts } from "../../testing/tool.ts";
// colocation-ignore: a press on a real drawing, for what shows during the drag and what it writes
import { draw } from "./attach.ts";
import { freezeShapes, writeShapes } from "./internals.ts";
import { type MoveToolOptions, moveTool } from "./move.ts";

const CHARACTER = [
  square("l1", 0, "body/eyeL"),
  square("l2", 40, "body/eyeL"),
  square("r1", 80, "body/eyeR"),
  square("r2", 120, "body/eyeR"),
  square("m", 160, "body"),
  square("tree", 300),
  square("sun", 340),
];
const [ON_L1, ON_L2, ON_R1, ON_M, ON_TREE] = [15, 55, 95, 175, 315];
const WHOLE = "l1 l2 r1 r2 m";

function open(shapes: Square[] = CHARACTER, options?: MoveToolOptions) {
  const canvas = canvasForSquares();
  const tool = moveTool(options);
  const drawing = draw(canvas, { tool });
  drawing.update(shapes);
  return {
    ...mouseOn(canvas),
    tool,
    drawing,
    selected: () => drawing.selection.ids.join(" "),
    left: (id: string) => drawing.getByIds([id])[0]?.transform?.[4] ?? 0,
  };
}
const change = (id: string, more: Partial<Square>) =>
  CHARACTER.map((shape) => (shape.id === id ? { ...shape, ...more } : shape));

describe("what a press of moveTool selects", () => {
  it("is the whole outermost group, or the shape in no group", () => {
    const t = open();
    t.press(ON_L1);
    expect(t.selected()).toBe(WHOLE);
    t.press(ON_L1);
    expect(t.selected()).toBe(WHOLE);
    t.press(ON_TREE);
    expect(t.selected()).toBe("tree");
  });

  it("is one level further in with a double press, down to the shape", () => {
    const t = open();
    t.twice(ON_L1);
    expect(t.selected()).toBe("l1 l2");
    t.twice(ON_L1);
    expect(t.selected()).toBe("l1");
    t.twice(ON_L1);
    expect(t.selected()).toBe("l1");
    expect(t.drawing.getByIds(["l1"])[0]?.d).toBe(CHARACTER[0]?.d);
  });

  it("does not go in twice for three presses in a row", () => {
    const t = open();
    t.twice(ON_L1);
    t.again(ON_L1);
    expect(t.selected()).toBe("l1 l2");
  });

  it("stays inside the group while a part of it is selected", () => {
    const t = open();
    t.twice(ON_L1);
    t.press(ON_R1);
    expect(t.selected()).toBe("r1 r2");
    t.press(ON_M);
    expect(t.selected()).toBe("m");
    t.drawing.select(["l1"]);
    t.press(ON_L2);
    expect(t.selected()).toBe("l2");
    t.press(ON_M);
    expect(t.selected()).toBe("m");
    t.press(ON_TREE);
    t.press(ON_M);
    expect(t.selected()).toBe(WHOLE);
  });

  it("is every group that a frame touches, whole", () => {
    const t = open();
    t.drag([200, 90], [180, 5]);
    expect(t.selected()).toBe(WHOLE);
    t.drag([280, 90], [310, 5]);
    expect(t.selected()).toBe("tree");
    t.drag([250, 90], [60, 5], { shiftKey: true });
    expect(t.selected()).toBe(`${WHOLE} tree`);
  });

  it.each(["Shift", "adding"])("adds and takes out whole groups with %s", (how) => {
    const t = open();
    if (how === "adding") toolParts(t.tool).adding = true;
    const add = (x: number) => t.press(x, 5, { shiftKey: how === "Shift" });
    add(ON_TREE);
    add(ON_L1);
    expect(t.selected()).toBe(`${WHOLE} tree`);
    add(ON_M);
    expect(t.selected()).toBe("tree");
  });

  it("adds and takes out the parts of a group inside it", () => {
    const t = open();
    t.twice(ON_L1);
    t.press(ON_M, 5, { shiftKey: true });
    expect(t.selected()).toBe("l1 l2 m");
    t.press(ON_L2, 5, { shiftKey: true });
    expect(t.selected()).toBe("m");
  });

  it("selects one of several on release, and moves all of them by a drag", () => {
    const t = open();
    t.drawing.select(["body", "tree"]);
    t.drag([ON_L1, 5], [ON_L1 + 30, 5]);
    expect([t.selected(), t.left("tree"), t.left("m")]).toEqual([`${WHOLE} tree`, 330, 190]);
    t.press(ON_L1 + 30);
    expect(t.selected()).toBe(WHOLE);
  });

  it("goes in under a corner handle too, and still resizes by a drag from it", () => {
    const t = open();
    t.press(ON_L1);
    t.twice(1, 1);
    expect(t.selected()).toBe("l1 l2");
    t.press(ON_TREE);
    t.press(ON_L1);
    t.drag([-4, -4], [-50, -30]);
    expect(t.selected()).toBe(WHOLE);
    expect(t.left("l1")).toBeLessThan(-20);
  });

  it("goes in on the first shape again after a drag", () => {
    const t = open();
    t.drag([ON_L1, 5], [ON_L1 + 8, 5]);
    t.again(ON_L1 + 8);
    expect(t.selected()).toBe(WHOLE);
  });
});

describe("a group that someone else holds a shape of", () => {
  it("is not selected by a press, and a double press selects the part nobody holds", () => {
    const t = open();
    freezeShapes(t.drawing, ["l1", "l2"]);
    t.press(ON_M);
    expect(t.selected()).toBe("");
    t.twice(ON_M);
    expect(t.selected()).toBe("m");
    t.press(ON_TREE);
    t.twice(ON_R1);
    expect(t.selected()).toBe("r1 r2");
    t.press(ON_L1);
    expect(t.selected()).toBe("");
  });

  it("is not selected by a frame", () => {
    const t = open();
    freezeShapes(t.drawing, ["l1"]);
    t.drag([400, 90], [60, 5]);
    expect(t.selected()).toBe("tree sun");
  });
});

describe("the hidden and locked shapes of a group", () => {
  it("move with the whole group, and a locked one is seen moving", () => {
    const t = open([
      square("hat", 0, "body", { hidden: true }),
      square("scarf", 40, "body", { locked: true }),
      square("a", 80, "body"),
      square("b", 120, "body"),
    ]);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (paint: FrameRequestCallback) => frames.push(paint));
    let shown: Record<string, number | undefined> = {};
    const stop = t.drawing.onChange((change) => {
      const moved = Object.entries(change.shapes).map(([id, s]) => [id, s?.transform?.[4]]);
      shown = { ...shown, ...Object.fromEntries(moved) };
    });
    t.hold([95, 5], [125, 5]);
    for (const paint of frames.splice(0)) paint(0);
    expect(t.selected()).toBe("a b");
    expect(shown).toEqual({ hat: 30, scarf: 70, a: 110, b: 150 });
    stop();
    t.release([125, 5]);
    t.drawing.update([{ id: "hat", hidden: false }]);
    expect(["hat", "scarf", "a", "b"].map(t.left)).toEqual([30, 70, 110, 150]);
    t.drawing.undo();
    t.drawing.undo();
    expect(["hat", "scarf", "a", "b"].map(t.left)).toEqual([0, 40, 80, 120]);
  });

  it("are resized with the whole group by a corner", () => {
    const t = open([square("hat", 0, "body", { hidden: true }), ...CHARACTER.slice(4, 5)]);
    t.press(ON_M);
    t.drag([194, 34], [234, 74]);
    const [hat, m] = t.drawing.getByIds(["hat", "m"]);
    expect(m?.transform?.[0]).toBeGreaterThan(1.5);
    expect(hat?.transform?.[0]).toBe(m?.transform?.[0]);
  });

  it("are rotated with the whole group, around the center of its frame", () => {
    const ids = ["hat", "scarf", "a", "b"];
    const t = open([
      square("hat", 0, "body", { hidden: true }),
      square("scarf", 40, "body", { locked: true }),
      square("a", 80, "body"),
      square("b", 120, "body"),
    ]);
    t.press(ON_R1);
    t.drag([115, -28], [158, 15]);
    const turned = t.drawing
      .getByIds(ids)
      .map(({ transform = [] }) => transform.map((n) => Math.round(n) + 0));
    expect(turned).toEqual([
      [0, 1, -1, 0, 130, -100],
      [0, 1, -1, 0, 130, -60],
      [0, 1, -1, 0, 130, -20],
      [0, 1, -1, 0, 130, 20],
    ]);
    t.drawing.undo();
    expect(ids.map(t.left)).toEqual([0, 40, 80, 120]);
  });

  it("stay when only a part of the group moves", () => {
    const t = open(change("m", { hidden: true }));
    t.twice(ON_L1);
    t.drag([ON_L1, 5], [ON_L1, 45]);
    expect(t.drawing.getByIds(["l2", "m"]).map((s) => s.transform?.[5])).toEqual([40, 0]);
  });

  it("do not keep a double press from going in", () => {
    const t = open(change("m", { hidden: true }));
    t.twice(ON_L1);
    expect(t.selected()).toBe("l1 l2");
    t.twice(ON_L1);
    expect(t.selected()).toBe("l1");
    const eyeAlone = open([...CHARACTER.slice(0, 2), square("tree", 300)]);
    eyeAlone.press(ON_L1);
    expect(eyeAlone.selected()).toBe("l1 l2");
    eyeAlone.twice(ON_L1);
    expect(eyeAlone.selected()).toBe("l1");
  });

  it("go along with the one shape that is left to select, which counts as one shape", () => {
    const t = open([square("a", 0, "g"), square("b", 40, "g", { hidden: true })]);
    t.twice(5);
    expect(t.selected()).toBe("a");
    t.drag([5, 5], [35, 5]);
    expect([t.left("a"), t.left("b")]).toEqual([30, 70]);
  });
});

describe("a drag of a group while something else changes it", () => {
  it("writes nothing for the whole group, and still moves the shapes beside it", () => {
    const t = open();
    t.drawing.select(["body", "tree"]);
    t.hold([ON_L1, 5], [ON_L1 + 30, 5]);
    const mouth = t.drawing.getByIds(["m"])[0];
    if (!mouth) throw new Error("no mouth");
    writeShapes(t.drawing, { m: { ...mouth, transform: [1, 0, 0, 1, 160, 7] } });
    t.release([ON_L1 + 30, 5]);
    expect(["l1", "l2", "r1", "r2", "m", "tree"].map(t.left)).toEqual([0, 40, 80, 120, 160, 330]);
  });

  it("writes nothing when a hidden shape of it is changed or held", () => {
    for (const held of [false, true]) {
      const t = open(change("m", { hidden: true }));
      t.hold([ON_L1, 5], [ON_L1 + 30, 5]);
      if (held) freezeShapes(t.drawing, ["m"]);
      else writeShapes(t.drawing, { m: null });
      t.release([ON_L1 + 30, 5]);
      expect(t.left("l1")).toBe(0);
    }
  });
});

describe("the frames moveTool draws around groups", () => {
  type Rect = [x: number, y: number, width: number, height: number];
  const shape = (id: string, x: number, groups = ""): Shape => ({
    type: "path",
    id,
    z: id,
    d: `M${x} 0H${x + 30}V30H${x}Z`,
    style: { fillStyle: "#000" },
    ...(groups && { groups: groups.split("/") }),
  });

  function drawn(selection: string[], options: MoveToolOptions = {}) {
    const rects: string[] = [];
    let dashed = false;
    const ctx = {
      strokeStyle: "",
      globalAlpha: 1,
      save() {},
      restore() {
        this.globalAlpha = 1;
      },
      transform() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      rect() {},
      fill() {},
      stroke() {},
      setLineDash(dash: number[]) {
        dashed = dash.length > 0;
      },
      strokeRect(...[x, , width]: Rect) {
        const look = this.globalAlpha < 1 ? "faint" : dashed ? "dashed" : "thin";
        rects.push(`${look} ${x} to ${x + width}`);
      },
    };
    const store = fakeStore([
      shape("a", 0, "body/eye"),
      shape("b", 50, "body/eye"),
      shape("c", 100, "body"),
      shape("d", 200),
    ]);
    const { env } = toolOn(moveTool(), store, {
      selection: () => selection,
      unitsPerPixel: () => 1,
    });
    toolParts(moveTool(options)).overlay?.(
      ctx as unknown as CanvasRenderingContext2D,
      store.getScene,
      env,
    );
    return rects;
  }

  it("are one dashed frame for a whole group, without a box for each shape", () => {
    expect(drawn(["a", "b", "c"])).toEqual(["dashed -4 to 134"]);
  });

  it("are a thin box for each group and each shape beside it", () => {
    expect(drawn(["a", "b", "c", "d"])).toEqual([
      "thin -1 to 131",
      "thin 199 to 231",
      "dashed -4 to 234",
    ]);
  });

  it("are a faint one around the group that the selected part is in", () => {
    expect(drawn(["a", "b"])).toEqual(["faint -4 to 134", "dashed -4 to 84"]);
    expect(drawn(["a"])).toEqual(["faint -4 to 84", "dashed -4 to 34"]);
  });

  it("are none with frame: false", () => {
    expect(drawn(["a"], { frame: false })).toEqual([]);
  });
});
