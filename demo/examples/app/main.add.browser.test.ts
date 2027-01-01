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
const far = { id: "c", d: "M500 100H600V200H500Z", style: FILLED };
const IN_BOX: XY = [350, 250];
const IN_FAR: XY = [550, 150];

function open(options?: DrawingAppOptions, who: "mouse" | "touch" = "touch") {
  const t = selectApp([curve, box, far], options, who);
  const button = (name: string) =>
    t.root.querySelector<HTMLButtonElement>(
      `.p2d-selection button[aria-label="${name}"]`,
    ) as HTMLButtonElement;
  const isAdding = () => button("Select more").getAttribute("aria-pressed") === "true";
  return { ...t, button, isAdding, tapAdd: () => userEvent.click(button("Select more")) };
}

describe("Add in the bar of the selected shapes", () => {
  it.each([
    ["select", undefined],
    ["move", ["pen", "move", "edit"]],
  ] as const)("picks shapes one by one with a finger alone, with %s", async (tool, tools) => {
    const t = open({ tool, ...(tools && { tools }) });
    t.press(MIDDLE_OF_CURVE);
    expect(t.isAdding()).toBe(false);
    await t.tapAdd();
    expect(t.isAdding()).toBe(true);
    t.press(IN_BOX);
    t.press(IN_FAR);
    expect(t.selected()).toEqual(["a", "b", "c"]);
    t.press(IN_BOX);
    expect(t.selected()).toEqual(["a", "c"]);
    await t.tapAdd();
    expect(t.isAdding()).toBe(false);
    t.press(IN_BOX);
    expect(t.selected()).toEqual(["b"]);
  });

  it("keeps the selection on a press on a blank place, and adds what a box touches", async () => {
    const t = open();
    t.press(MIDDLE_OF_CURVE);
    await t.tapAdd();
    t.press(NOWHERE);
    expect(t.selected()).toEqual(["a"]);
    expect(t.isAdding()).toBe(true);
    t.drag([450, 400], [350, 250]);
    expect(t.selected()).toEqual(["a", "b"]);
  });

  it("moves all of them together, by a drag from the shape that is added", async () => {
    const t = open();
    t.press(MIDDLE_OF_CURVE);
    await t.tapAdd();
    t.drag(IN_BOX, [370, 280]);
    expect(t.selected()).toEqual(["a", "b"]);
    expect([t.movedBy("a"), t.movedBy("b"), t.movedBy("c")]).toEqual([
      [20, 30],
      [20, 30],
      [0, 0],
    ]);
  });

  it("goes off with another tool", async () => {
    const t = open();
    t.press(IN_BOX);
    await t.tapAdd();
    t.app.tool = "pen";
    t.app.tool = "select";
    t.press(IN_BOX);
    expect(t.isAdding()).toBe(false);
  });

  it("goes off when nothing is selected", async () => {
    const t = open();
    const empty: (() => void)[] = [
      () => t.press(IN_BOX),
      () => pressKey(t.root, "Escape"),
      () => t.drawing.select([]),
    ];
    for (const deselect of empty) {
      t.press(IN_BOX);
      await t.tapAdd();
      deselect();
      expect(t.selected()).toEqual([]);
      t.press(IN_FAR);
      expect(t.isAdding()).toBe(false);
      t.press(NOWHERE);
    }
  });

  it("ends the editing of points, which turns it off again", async () => {
    const t = open();
    t.pressTwice(MIDDLE_OF_CURVE);
    expect(t.stage()).toBe("points");
    await t.tapAdd();
    expect([t.stage(), t.isAdding()]).toEqual(["whole", true]);
    t.press(IN_BOX);
    expect(t.selected()).toEqual(["a", "b"]);
    t.press(IN_BOX);
    pressKey(t.canvas, "Enter");
    expect([t.stage(), t.isAdding()]).toEqual(["points", false]);
  });

  it("takes a shape out and puts it back on two quick presses, and shows no points", async () => {
    const t = open();
    t.press(IN_BOX);
    await t.tapAdd();
    t.press(IN_FAR);
    t.pressTwice(IN_FAR);
    expect(t.selected()).toEqual(["b", "c"]);
    expect(t.stage()).toBe("whole");
  });

  it("leaves the selection as it is when two fingers zoom", async () => {
    const t = open();
    t.press(IN_BOX);
    await t.tapAdd();
    for (const first of [IN_BOX, IN_FAR]) {
      const { zoom } = t.drawing.view;
      t.pinch([first], [700, 450], 60);
      expect(t.drawing.view.zoom).toBeGreaterThan(zoom);
      expect(t.selected()).toEqual(["b"]);
      expect(t.isAdding()).toBe(true);
      t.drawing.changeCanvas({ reset: true });
    }
  });

  it("is not there with a tool that cannot add", () => {
    const t = open({ tools: ["pen", "move", "edit"], tool: "edit" });
    t.press(IN_BOX);
    expect(t.button("Duplicate").checkVisibility()).toBe(true);
    expect(t.button("Select more").checkVisibility()).toBe(false);
    t.app.tool = "move";
    expect(t.button("Select more").checkVisibility()).toBe(true);
  });

  it("stays away while the app is disabled, with a tool that cannot add", () => {
    const t = open({ tools: ["pen", "move", "edit"], tool: "edit" });
    t.press(IN_BOX);
    t.app.disabled = true;
    expect(t.button("Duplicate").checkVisibility()).toBe(true);
    expect(t.button("Select more").checkVisibility()).toBe(false);
  });

  it("gives the focus to the canvas when a key takes it away", () => {
    const t = open({ tools: ["pen", "move", "edit"], tool: "move" });
    t.press(IN_BOX);
    t.button("Select more").focus();
    pressKey(t.button("Select more"), "a");
    expect(t.app.tool).toBe("edit");
    expect(document.activeElement).toBe(t.canvas);
  });

  it("is there in an app that takes one side of its paper from the room", async () => {
    const t = open({ height: undefined });
    t.drawing.select(["b"]);
    await t.tapAdd();
    expect(t.isAdding()).toBe(true);
  });

  it("is disabled with the app, and off after it", async () => {
    const t = open();
    t.press(IN_BOX);
    await t.tapAdd();
    t.app.disabled = true;
    expect(t.button("Select more").disabled).toBe(true);
    expect(t.button("Select more").checkVisibility()).toBe(true);
    t.app.disabled = false;
    expect(t.isAdding()).toBe(false);
  });

  it("does not change what Shift does", () => {
    const t = open({}, "mouse");
    t.press(MIDDLE_OF_CURVE);
    t.press(IN_BOX, { shiftKey: true });
    expect(t.selected()).toEqual(["a", "b"]);
    t.press(IN_BOX, { shiftKey: true });
    expect(t.selected()).toEqual(["a"]);
    t.press(NOWHERE, { shiftKey: true });
    expect(t.selected()).toEqual([]);
  });
});

it.each(["light", "dark"] as const)("axe-core finds no violation in Add, %s", async (name) => {
  const { container, root, drawing } = mountApp({ tool: "select", theme: name }, 390, 700);
  theme(container, name);
  drawing.update([box]);
  drawing.select(["b"]);
  root.querySelector<HTMLButtonElement>('.p2d-selection button[aria-label="Select more"]')?.click();
  expect(root.querySelector('.p2d-selection [aria-pressed="true"]')).not.toBeNull();
  expect(await axeViolations(root)).toEqual([]);
});
// 時間を測るための一時的な行
