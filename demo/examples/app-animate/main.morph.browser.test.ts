import { animate, toAnimatedSVG } from "path2draw/animate";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fire, frames, setup as mount } from "../../testing/app-main-mount.ts";
import { axeViolations, later } from "../../testing/ui.ts";

const MORPH = "Morph the lower shape into the upper one";
const SPLIT = "Split into two shapes to edit";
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
  style: { fillStyle: "#1971c2" },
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

const MORPH_MOTION = { type: "morph", duration: 1 } as const;
/** Inside the triangle, and outside the box, which is from 100 100 to 200 200 */
const IN_TRIANGLE = [320, 230] as const;
const IN_BOX = [150, 150] as const;

describe("a morph in the drawing app", () => {
  it.each([
    ["wide", 1000, 600],
    ["phone", 390, 844],
  ])("is the motion of a group of two shapes, which stay as they are (%s)", async (_, w, h) => {
    const { root, drawing, bar, motion, button, select } = await setup(w, h);
    const before = drawing.shapes;
    await select("box", "triangle");
    await userEvent.click(bar());
    await frames();
    expect(motion().querySelector("select")?.disabled).toBe(true);
    await userEvent.click(button(MORPH));
    await frames();

    const [box, triangle] = drawing.getByIds(["box", "triangle"]);
    const group = box?.groups?.[0] as string;
    expect(box).toMatchObject({ ...BOX, groupMotions: { [group]: MORPH_MOTION } });
    expect(triangle).toMatchObject({ ...TRIANGLE, groups: [group] });
    expect(drawing.selection.ids).toHaveLength(2);
    expect(motion().querySelector("select")?.value).toBe("morph");
    expect(button(SPLIT).hidden).toBe(true);
    expect(toAnimatedSVG(drawing)).toContain('<animate attributeName="d"');
    expect(await axeViolations(root)).toEqual([]);

    drawing.undo();
    expect(drawing.shapes).toEqual(before);
    drawing.redo();
    await select("box", "triangle");
    button("Remove").click();
    await frames();
    expect(drawing.getByIds(["box"])[0]).toMatchObject({ ...BOX, groups: [group] });
    expect(drawing.getByIds(["box"])[0]).not.toHaveProperty("groupMotions");
    // A group of two shapes can take it back
    const kind = motion().querySelector("select")!;
    kind.value = "morph";
    kind.dispatchEvent(new Event("change"));
    expect(drawing.getByIds(["box"])[0]?.groupMotions).toEqual({ [group]: MORPH_MOTION });
  });

  it("shows the form that is selected, with the other one faint, and lets it be changed", async () => {
    const { root, drawing, select } = await setup(1000, 600);
    const group = drawing.group(["box", "triangle"]) as string;
    drawing.update([{ id: group, motion: MORPH_MOTION }]);
    root.querySelector<HTMLButtonElement>('.p2d-play button[aria-label="Stop"]')?.click();
    const canvas = root.querySelector<HTMLCanvasElement>("canvas")!;
    const pixels = canvas.getContext("2d")!;
    const alphaAt = ([x, y]: readonly [number, number]) => {
      const { left, top } = canvas.getBoundingClientRect();
      const from = drawing.pointOf({ clientX: left, clientY: top });
      const to = drawing.pointOf({ clientX: left + 1, clientY: top });
      const perUnit = canvas.width / canvas.getBoundingClientRect().width / (to.x - from.x);
      const at = [(x - from.x) * perUnit, (y - from.y) * perUnit] as const;
      // How far it is from the white of the paper
      return 255 - Math.min(...pixels.getImageData(...at, 1, 1).data.slice(0, 3));
    };
    const shown = async (...ids: string[]) => {
      await select(...ids);
      return [IN_BOX, IN_TRIANGLE].map(alphaAt) as [number, number];
    };
    const [box, none] = await shown();
    expect([box > 100, none]).toEqual([true, 0]);
    const [faintBox, triangle] = await shown("triangle");
    expect([faintBox > 20 && faintBox < 80, triangle > 100]).toEqual([true, true]);
    const [wholeBox, faintTriangle] = await shown("box");
    expect([wholeBox, faintTriangle > 20 && faintTriangle < 80]).toEqual([box, true]);
    expect((await shown("box", "triangle"))[1]).toBe(0);
  });

  it("of a shape alone is made the morph of a group, and gives its form back when it goes", async () => {
    const { drawing, motion, button, select } = await setup(1000, 600);
    const d = "M25 -50L75 -100L75 -50Z";
    drawing.update([{ id: "box", motion: { type: "morph", d, duration: 2, to: "in" } }]);
    await select("box");
    button(SPLIT).click();
    await frames();
    const [box, other] = drawing.selection.shapes;
    const group = box?.groups?.[0] as string;
    expect(box).not.toHaveProperty("motion");
    expect(box?.groupMotions).toEqual({ [group]: { type: "morph", duration: 2, to: "in" } });
    expect(other).toMatchObject({ d, transform: BOX.transform, style: BOX.style });
    drawing.undo();

    const kind = () => motion().querySelector("select")!;
    for (const [value, selected] of [
      ["move", 1],
      ["", 2],
    ] as const) {
      await select("box");
      kind().value = value;
      kind().dispatchEvent(new Event("change"));
      await frames();
      expect(drawing.shapes).toHaveLength(4);
      expect(drawing.selection.ids).toHaveLength(selected);
      expect(drawing.getByIds(["box"])[0]?.motion?.type).toBe(value || undefined);
      drawing.undo();
    }
  });

  it.each([
    ["out", "box", "triangle"],
    ["in", "triangle", "box"],
  ] as const)("has a button for the points of each form (%s)", async (to, before, after) => {
    const { root, drawing, select } = await setup(390, 844);
    const button = (name: string) =>
      root.querySelector<HTMLButtonElement>(`.p2d-selection > button[aria-label="${name}"]`)!;
    const press = async (name: string) => {
      await userEvent.click(button(name));
      await frames();
    };
    const state = () => [
      drawing.selection.ids,
      ...["Edit before", "Edit after"].map((name) => button(name).getAttribute("aria-pressed")),
    ];
    await select("box", "triangle");
    expect([button("Edit before").hidden, button("Points").hidden]).toEqual([true, false]);
    const group = drawing.group(["box", "triangle"]) as string;
    drawing.update([{ id: group, motion: { ...MORPH_MOTION, to } }]);
    await select(group);
    expect([button("Edit before").hidden, button("Points").hidden]).toEqual([false, true]);
    const shapes = drawing.shapes;

    await press("Edit before");
    expect(state()).toEqual([[before], "true", "false"]);
    await press("Edit after");
    expect(state()).toEqual([[after], "false", "true"]);
    await press("Edit after");
    expect(drawing.selection.ids).toHaveLength(2);
    expect(state().slice(1)).toEqual(["false", "false"]);
    expect(drawing.shapes).toEqual(shapes);

    drawing.update([{ id: after, locked: true }]);
    await frames();
    expect([button("Edit before").disabled, button("Edit after").disabled]).toEqual([false, true]);
  });

  it("keeps the group and its motion when a point of its upper form is dragged", async () => {
    const { root, drawing, select } = await setup(1000, 600);
    const group = drawing.group(["box", "triangle"]) as string;
    drawing.update([{ id: group, motion: MORPH_MOTION }]);
    await select(group);
    await userEvent.click(root.querySelector('.p2d-selection > button[aria-label="Edit after"]')!);
    await frames();
    const canvas = root.querySelector<HTMLCanvasElement>("canvas")!;
    const { left, top } = canvas.getBoundingClientRect();
    const from = drawing.pointOf({ clientX: left, clientY: top });
    const to = drawing.pointOf({ clientX: left + 1, clientY: top });
    const press = (type: string, x: number, y: number) =>
      fire(canvas, type, [0, 0], {
        clientX: left + (x - from.x) / (to.x - from.x),
        clientY: top + (y - from.y) / (to.x - from.x),
      });
    // The corner of the triangle at 400 250
    press("pointerdown", 400, 250);
    press("pointermove", 420, 270);
    press("pointerup", 420, 270);
    const [box, triangle] = drawing.getByIds(["box", "triangle"]);
    expect(box).toMatchObject({ d: BOX.d, groupMotions: { [group]: MORPH_MOTION } });
    expect(triangle?.groups).toEqual([group]);
    expect(triangle?.d).not.toBe(TRIANGLE.d);
    expect(drawing.selection.ids).toEqual(["triangle"]);
  });

  it("is always among the kinds, and can be chosen only for a group of two shapes", async () => {
    const { drawing, motion, select } = await setup(1000, 600);
    const morph = () => motion().querySelector<HTMLOptionElement>('option[value="morph"]')!;
    await select("box");
    expect(morph().disabled).toBe(true);
    const pair = drawing.group(["box", "triangle"]) as string;
    await select(pair);
    expect(morph().disabled).toBe(false);
    await select("words");
    expect(morph().disabled).toBe(true);
  });

  it("cannot be made with a text or of three shapes", async () => {
    const { bar, select } = await setup(1000, 600);
    for (const ids of [
      ["box", "words"],
      ["box", "words", "triangle"],
    ]) {
      await select(...ids);
      expect([bar().checkVisibility(), bar().disabled]).toEqual([true, true]);
    }
  });
});
