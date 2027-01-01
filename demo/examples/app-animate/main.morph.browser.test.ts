import { animate, toAnimatedSVG } from "path2draw/animate";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { frames, setup as mount } from "../../testing/app-main-mount.ts";
import { axeViolations, later } from "../../testing/ui.ts";

const MORPH = "Morph the lower shape into the upper one";
const SPLIT = "Split into two shapes";
const BOX = {
  id: "box",
  d: "M0 0H50V50H0Z",
  transform: [0, 2, -2, 0, 200, 100],
  style: { fillStyle: "#ffd43b" },
} as const;
const TRIANGLE = {
  id: "triangle",
  d: "M0 0L100 100H0Z",
  transform: [1, 0, 0, 1, 300, 150],
  style: { fillStyle: "#1971c2", strokeStyle: "#e03131", lineWidth: 6 },
} as const;
const WORDS = {
  id: "words",
  d: "M0 0H60V24H0Z",
  text: { value: "abc", size: 20, family: "sans-serif" },
  style: { fillStyle: "#333" },
} as const;

async function setup(width: number, height: number) {
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const { app, root } = mount({ tool: "select", animate }, width, height);
  const { drawing } = app;
  drawing.update([TRIANGLE, WORDS]);
  drawing.update([{ ...BOX, z: "1" }]);
  await frames();
  const bar = () =>
    root.querySelector<HTMLButtonElement>('.p2d-selection > button[aria-label="Motion"]')!;
  const motion = () =>
    root.querySelector<HTMLDetailsElement>('.p2d-inspector details[data-section="motion"]')!;
  const button = (name: string) =>
    [...motion().querySelectorAll("button")].find((b) => b.textContent === name)!;
  const select = async (...ids: string[]) => {
    drawing.select(ids);
    await frames();
  };
  return { root, drawing, bar, motion, button, select };
}

describe("a morph in the drawing app", () => {
  it.each([
    ["wide", 1000, 600],
    ["phone", 390, 844],
  ])("is made of two shapes, and split into two again (%s)", async (_, width, height) => {
    const { root, drawing, bar, motion, button, select } = await setup(width, height);
    const before = drawing.shapes;
    await select("box", "triangle");
    await userEvent.click(bar());
    await frames();
    expect(motion().querySelector("select")?.checkVisibility()).toBe(false);
    expect(await axeViolations(root)).toEqual([]);
    await userEvent.click(button(MORPH));
    await frames();

    expect(drawing.shapes.map(({ id }) => id)).toEqual(["box", "words"]);
    // The corners 300 150, 400 250 and 300 250 in the units of the box, which is turned and doubled
    expect(drawing.getByIds(["box"])[0]?.motion).toEqual({
      type: "morph",
      d: "M25 -50L75 -100L75 -50Z",
      // Twice as wide in the doubled box
      style: { fillStyle: "#1971c2", strokeStyle: "#e03131", lineWidth: 3 },
      duration: 1,
    });
    expect(motion().querySelector("select")?.value).toBe("morph");
    expect(button(MORPH).checkVisibility()).toBe(false);
    expect(toAnimatedSVG(drawing)).toContain('<animate attributeName="d"');
    expect(await axeViolations(root)).toEqual([]);

    drawing.undo();
    expect(drawing.shapes).toEqual(before);
    drawing.redo();
    await select("box");
    await userEvent.click(button(SPLIT));
    await frames();
    expect(drawing.shapes).toHaveLength(3);
    expect(drawing.getByIds(["box"])[0]).not.toHaveProperty("motion");
    expect(drawing.selection.ids).toHaveLength(2);
    drawing.select(drawing.selection.ids.filter((id) => id !== "box"));
    expect(drawing.selection.shapes[0]?.style).toEqual({ ...TRIANGLE.style, lineWidth: 3 });
    expect(drawing.getByIds(["box"])[0]?.style).toEqual(BOX.style);
    const { left, top, right, bottom } = drawing.selection.bounds as DOMRectReadOnly;
    expect([left, top, right, bottom].map(Math.round)).toEqual([300, 150, 400, 250]);
    drawing.undo();
    expect(drawing.shapes).toHaveLength(2);
  });

  it("gives the other shape back when another motion, or none, takes its place", async () => {
    const { drawing, motion, button, select } = await setup(1000, 600);
    const kind = () => motion().querySelector("select")!;
    for (const [value, selected] of [
      ["move", 1],
      ["", 2],
    ] as const) {
      await select("box", "triangle");
      button(MORPH).click();
      await frames();
      expect(button("Remove").hidden).toBe(true);
      kind().value = value;
      kind().dispatchEvent(new Event("change"));
      await frames();
      expect(drawing.shapes).toHaveLength(3);
      expect(drawing.selection.ids).toHaveLength(selected);
      expect(drawing.getByIds(["box"])[0]?.motion?.type).toBe(value || undefined);
      drawing.undo();
      drawing.undo();
    }
  });

  it("has no button for a text or for three shapes", async () => {
    const { bar, select } = await setup(1000, 600);
    for (const ids of [
      ["box", "words"],
      ["box", "words", "triangle"],
    ]) {
      await select(...ids);
      expect(bar().checkVisibility()).toBe(false);
    }
  });
});
