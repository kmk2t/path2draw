import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { mountApp, press as pressKey, theme } from "../../testing/app-layers-mount.ts";
import {
  CURVE,
  FILLED,
  INK,
  MIDDLE_OF_CURVE,
  NOWHERE,
  selectApp,
  type XY,
} from "../../testing/select-app.ts";
import { axeViolations } from "../../testing/ui.ts";

const curve = { id: "a", d: CURVE, style: INK };
const box = { id: "b", d: "M300 200H400V300H300Z", style: FILLED };
const TIGHT = { ...FILLED, lineJoin: "round" } as const;
const inTheCorner = { id: "c", d: "M690 490H790V590H690Z", style: TIGHT };
const IN_BOX: XY = [350, 250];
const LOW = { id: "l", d: "M350 500H450V590H350Z", style: FILLED };

const barOf = (root: HTMLElement) => {
  const bar = root.querySelector<HTMLElement>(".p2d-selection");
  const button = (name: string) =>
    bar?.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`) as HTMLButtonElement;
  return {
    bar,
    shows: () => !!bar?.checkVisibility(),
    button,
    click: (name: string) => button(name).click(),
  };
};

function open(
  shapes: Parameters<typeof selectApp>[0],
  options?: DrawingAppOptions,
  who?: "mouse" | "touch",
) {
  const t = selectApp(shapes, options, who);
  const placeOf = (id: string) => {
    const { transform } = t.shape(id);
    return [transform?.[4] ?? 0, transform?.[5] ?? 0] as const;
  };
  const places = () => t.drawing.shapes.map((shape) => placeOf(shape.id));
  return { ...t, ...barOf(t.root), places };
}

const overlap = (a: DOMRect, b: DOMRect) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe("the bar of the selected shapes", () => {
  it("shows while a shape is selected, with Color, Duplicate, Delete and Select more", () => {
    const t = open([curve]);
    expect(t.shows()).toBe(false);
    t.press(MIDDLE_OF_CURVE);
    expect(t.shows()).toBe(true);
    expect(t.bar?.getAttribute("role")).toBe("group");
    expect(t.bar?.getAttribute("aria-label")).toBe("Selected shapes");
    expect(
      [...(t.bar?.querySelectorAll("button:not([hidden])") ?? [])].map((b) => b.textContent),
    ).toEqual([
      "Color",
      "Points",
      "Effects",
      "Align",
      "Group",
      "Duplicate",
      "Delete",
      "Select more",
    ]);
    t.press(NOWHERE);
    expect(t.shows()).toBe(false);
  });

  it("puts each copy 16px to the right and down of the one before, and selects it", () => {
    const t = open([box]);
    t.press(IN_BOX);
    t.click("Duplicate");
    const [first] = t.selected();
    t.click("Duplicate");
    expect(t.drawing.shapes).toHaveLength(3);
    expect(t.selected()).toEqual([t.drawing.shapes[2]?.id]);
    expect(t.drawing.shapes[1]?.id).toBe(first);
    const [, one, two] = t.places();
    const step = (16 * t.drawing.width) / t.root.querySelector(".p2d-app-paper")!.clientWidth;
    expect(one?.[0]).toBeCloseTo(step, 0);
    expect(one?.[1]).toBeCloseTo(step, 0);
    expect(two?.[0]).toBeCloseTo((one?.[0] ?? 0) * 2);
    expect(two?.[1]).toBeCloseTo((one?.[1] ?? 0) * 2);
    t.drawing.undo();
    expect(t.drawing.shapes).toHaveLength(2);
  });

  it("keeps the copies of a shape in the corner of the paper on it, each in its own place", () => {
    const t = open([inTheCorner]);
    t.press([740, 540]);
    t.click("Duplicate");
    const { bounds } = t.drawing.selection;
    expect(bounds?.right).toBeLessThanOrEqual(t.drawing.width);
    expect(bounds?.bottom).toBeLessThanOrEqual(t.drawing.height);
    t.click("Duplicate");
    const places = t.places();
    expect(new Set(places.map(([x]) => Math.round(x))).size).toBe(3);
    expect(new Set(places.map(([, y]) => Math.round(y))).size).toBe(3);
  });

  it.each([1.5, 2.5])("puts no copy on another when the paper ends %d steps away", (steps) => {
    const t = open([{ id: "n", d: "M400 300h100v100h-100Z", style: FILLED }]);
    const step = (16 * t.drawing.width) / t.root.querySelector(".p2d-app-paper")!.clientWidth;
    const halfTheLine = 3;
    const [x, y] = [800 - 500, 600 - 400].map((room) => room - halfTheLine - steps * step) as [
      number,
      number,
    ];
    t.drawing.update([{ id: "n", transform: [1, 0, 0, 1, x, y] }]);
    t.drawing.select(["n"]);
    for (let i = 0; i < 5; i++) t.click("Duplicate");
    const places = t.places();
    expect(new Set(places.map(([left]) => Math.round(left))).size).toBe(6);
    for (const [left, top] of places) {
      expect(left).toBeLessThanOrEqual(800 - 500);
      expect(top).toBeLessThanOrEqual(600 - 400);
    }
  });

  it("starts again to the right and down once the copy was moved", () => {
    const t = open([inTheCorner]);
    t.press([740, 540]);
    t.click("Duplicate");
    t.drag([720, 520], [400, 300]);
    const [from] = t.places().slice(-1);
    t.click("Duplicate");
    const [to] = t.places().slice(-1);
    expect(to?.[0]).toBeGreaterThan(from?.[0] ?? 0);
    expect(to?.[1]).toBeGreaterThan(from?.[1] ?? 0);
  });

  it("goes the other way only on the side where the paper ends", () => {
    const t = open([{ id: "r", d: "M690 200H790V300H690Z", style: TIGHT }]);
    t.press([740, 250]);
    t.click("Duplicate");
    const [x, y] = t.places()[1] ?? [0, 0];
    expect(x).toBeLessThan(0);
    expect(y).toBeGreaterThan(0);
  });

  it.each([
    ["right", "M690 200H795V300H690Z", -1, 1],
    ["bottom", "M300 490H400V595H300Z", 1, -1],
  ])(
    "turns back at the %s end of the paper for a thick line with sharp corners",
    (_, d, across, down) => {
      const t = open([{ id: "s", d, style: FILLED }]);
      t.drawing.select(["s"]);
      t.click("Duplicate");
      const [x, y] = t.places()[1] ?? [0, 0];
      expect(Math.sign(x)).toBe(across);
      expect(Math.sign(y)).toBe(down);
    },
  );

  it("puts the focus on the canvas after Delete", () => {
    const t = open([box]);
    t.press(IN_BOX);
    t.button("Delete").focus();
    t.click("Delete");
    expect(t.drawing.shapes).toHaveLength(0);
    expect(t.shows()).toBe(false);
    expect(document.activeElement).toBe(t.canvas);
    pressKey(t.canvas, "z", { ctrlKey: true });
    expect(t.drawing.shapes).toHaveLength(1);
    t.canvas.blur();
    expect(t.canvas.hasAttribute("tabindex")).toBe(false);
  });

  it("puts the focus on the canvas when a key takes the bar away from under it", () => {
    const t = open([box]);
    t.press(IN_BOX);
    t.button("Duplicate").focus();
    pressKey(t.button("Duplicate"), "Escape");
    expect(t.shows()).toBe(false);
    expect(document.activeElement).toBe(t.canvas);
  });

  it("is away while the canvas is pressed", () => {
    const t = open([box]);
    t.press(IN_BOX);
    t.down(IN_BOX);
    expect(t.shows()).toBe(false);
    t.fire("pointermove", [360, 260]);
    expect(t.shows()).toBe(false);
    t.fire("pointerup", [360, 260]);
    expect(t.shows()).toBe(true);
  });

  it("goes with the shape, above it or below it", () => {
    const t = open([box]);
    const top = () => (t.bar as HTMLElement).getBoundingClientRect().top;
    t.press(IN_BOX);
    const above = top();
    t.drag(IN_BOX, [350, 350]);
    expect(top()).toBeGreaterThan(above);
    t.drag([350, 350], [350, 60]);
    const paper = t.root.querySelector(".p2d-app-paper")!.getBoundingClientRect();
    const underTheShape = paper.top + (110 * paper.height) / t.drawing.height;
    expect(top()).toBeGreaterThan(underTheShape);
  });

  it.each([
    [320, 600],
    [390, 700],
    [640, 480],
    [1000, 640],
  ])("fits at %ipx, in two lines at most, on no other part of the canvas", (width, height) => {
    for (const lang of ["en", "ja"] as const) {
      const { root, drawing } = mountApp({ tool: "select", lang }, width, height);
      if (width < 640) root.style.setProperty("--p2d-target", "44px");
      drawing.update([box, LOW]);
      const { bar, shows } = barOf(root);
      const zoom = root.querySelector(".p2d-zoom") as HTMLElement;
      const stage = root.querySelector(".p2d-app-stage") as HTMLElement;
      for (const id of ["l", "b"]) {
        drawing.select([id]);
        expect(shows()).toBe(true);
        const at = (bar as HTMLElement).getBoundingClientRect();
        const room = stage.getBoundingClientRect();
        expect(at.left).toBeGreaterThanOrEqual(room.left);
        expect(at.right).toBeLessThanOrEqual(room.right);
        expect(overlap(at, zoom.getBoundingClientRect())).toBe(false);
        const buttons = [...(bar as HTMLElement).querySelectorAll("button:not([hidden])")];
        const boxes = buttons.map((button) => button.getBoundingClientRect());
        expect(new Set(boxes.map((b) => b.top)).size).toBe(width < 360 ? 2 : 1);
        const target = Number.parseFloat(getComputedStyle(buttons[0] as Element).minHeight);
        expect(target).toBeGreaterThanOrEqual(width < 640 ? 44 : 32);
        for (const b of boxes) {
          expect(b.height).toBeGreaterThanOrEqual(target);
          expect(b.width).toBeGreaterThanOrEqual(target);
          expect(b.height).toBeLessThan(Math.max(target, 44) + 8);
        }
      }
    }
  });

  it.each([["pen", "eraser"], ["pen"]] as const)("is not in an app with only %s", (...tools) => {
    const { root, drawing } = mountApp({ tools });
    drawing.update([box]);
    drawing.select(["b"]);
    expect(barOf(root).bar).toBeNull();
  });

  it("is away while the tool in use does not select", () => {
    const t = open([box], { tool: "pen" });
    t.drawing.select(["b"]);
    expect(t.shows()).toBe(false);
  });

  it("works in an app with Move and Edit", () => {
    for (const tool of ["move", "edit"] as const) {
      const t = open([box], { tools: ["pen", "move", "edit"], tool });
      t.press(IN_BOX);
      expect(t.shows()).toBe(true);
      t.click("Duplicate");
      expect(t.drawing.shapes).toHaveLength(2);
      expect(t.shows()).toBe(true);
      t.click("Delete");
      expect(t.drawing.shapes.map((shape) => shape.id)).toEqual(["b"]);
      t.app.destroy();
    }
  });

  it("works with a finger alone, from the points of a line to Delete", async () => {
    const t = open([curve], {}, "touch");
    t.press(MIDDLE_OF_CURVE);
    t.pressTwice(MIDDLE_OF_CURVE);
    expect(t.stage()).toBe("points");
    expect(t.shows()).toBe(true);
    t.drag(MIDDLE_OF_CURVE, [220, 60]);
    expect(t.shape("a").d).not.toBe(CURVE);
    t.press(NOWHERE);
    expect(t.stage()).toBe("whole");
    await userEvent.click(t.button("Duplicate"));
    expect(t.drawing.shapes).toHaveLength(2);
    const [copy] = t.selected();
    expect(copy).not.toBe("a");
    await userEvent.click(t.button("Delete"));
    expect(t.drawing.shapes.map((shape) => shape.id)).toEqual(["a"]);
    expect(t.shows()).toBe(false);
  });

  it.each(["Duplicate", "Delete"])("%s acts on the whole shape while its points show", (name) => {
    const t = open([curve]);
    t.pressTwice(MIDDLE_OF_CURVE);
    expect(t.stage()).toBe("points");
    t.click(name);
    const others = t.drawing.shapes.filter((shape) => shape.id !== "a");
    expect(others.map((shape) => shape.d)).toEqual(name === "Duplicate" ? [CURVE] : []);
    expect(t.drawing.shapes).toHaveLength(name === "Duplicate" ? 2 : 0);
  });

  it("is off while the app is disabled", () => {
    const t = open([box]);
    t.press(IN_BOX);
    t.app.disabled = true;
    expect(t.button("Duplicate").disabled).toBe(true);
    expect(t.button("Delete").disabled).toBe(true);
  });
});

describe("Ctrl or Cmd + D", () => {
  it.each(["ctrlKey", "metaKey"] as const)("duplicates what is selected with %s", (modifier) => {
    const t = open([box, curve]);
    t.drawing.select(["a", "b"]);
    const event = pressKey(t.root, "d", { [modifier]: true });
    expect(event.defaultPrevented).toBe(true);
    expect(t.drawing.shapes).toHaveLength(4);
    expect(t.selected()).toEqual(t.drawing.shapes.slice(2).map((shape) => shape.id));
  });

  it("is left to the browser with nothing selected, and in a text field", () => {
    const t = open([box]);
    expect(pressKey(t.root, "d", { ctrlKey: true }).defaultPrevented).toBe(false);
    t.drawing.select(["b"]);
    const field = document.createElement("input");
    t.root.append(field);
    expect(pressKey(field, "d", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(t.drawing.shapes).toHaveLength(1);
  });
});

it.each(["light", "dark"] as const)("axe-core finds no violation in the bar, %s", async (name) => {
  const { container, root, drawing } = mountApp({ tool: "select", theme: name }, 390, 700);
  theme(container, name);
  drawing.update([box]);
  drawing.select(["b"]);
  expect(barOf(root).shows()).toBe(true);
  expect(await axeViolations(root)).toEqual([]);
});
// 時間を測るための一時的な行
