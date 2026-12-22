import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { mountApp, press } from "../../testing/app-layers-mount.ts";
import { addShape, idsOf, shapeOf } from "../../testing/shapes.ts";
import { later } from "../../testing/ui.ts";

function setup() {
  const parts = mountApp({ tool: "move", paintPopover: false });
  const { drawing, root } = parts;
  const a = addShape(drawing, "M100 100L200 150", { strokeStyle: "#1f2328", lineWidth: 2 });
  const b = addShape(drawing, "M300 100L400 200", { strokeStyle: "#1c7ed6", lineWidth: 5 });
  const c = addShape(drawing, "M100 300L200 400", { strokeStyle: "#2f9e44", lineWidth: 8 });
  const face = (group: string, name: string) =>
    root
      .querySelector(`${group} input[aria-label="${name}"]`)
      ?.parentElement?.querySelector(".p2d-chip-face") as HTMLElement;
  const styles = (...ids: string[]) => ids.map((id) => shapeOf(drawing, id)?.style);
  const boxes = (...ids: string[]) =>
    ids.map((id) => {
      drawing.select([id]);
      const box = drawing.selection.bounds as DOMRectReadOnly;
      return [box.x, box.y, box.width, box.height];
    });
  return { ...parts, a, b, c, face, styles, boxes, target: root };
}

describe("the toolbar while several shapes are selected", () => {
  it("recolors every selected shape with one Undo", async () => {
    const { drawing, a, b, c, face, styles } = setup();
    drawing.select([a, b]);
    await userEvent.click(face(".p2d-palette", "Red"));
    expect(styles(a, b).map((s) => s?.strokeStyle)).toEqual(["#e03131", "#e03131"]);
    expect(styles(c)[0]?.strokeStyle).toBe("#2f9e44");
    drawing.undo();
    expect(styles(a, b, c).map((s) => s?.strokeStyle)).toEqual(["#1f2328", "#1c7ed6", "#2f9e44"]);
  });

  it("changes the width of every selected shape with one Undo", async () => {
    const { drawing, a, b, c, face, styles } = setup();
    drawing.select([a, c]);
    await userEvent.click(face(".p2d-widths", "Thick"));
    expect(styles(a, c).map((s) => s?.lineWidth)).toEqual([12, 12]);
    expect(styles(b)[0]?.lineWidth).toBe(5);
    drawing.undo();
    expect(styles(a, b, c).map((s) => s?.lineWidth)).toEqual([2, 5, 8]);
  });

  it("fills every selected shape with one Undo", async () => {
    const { drawing, root, a, b, c, face, styles } = setup();
    drawing.select([a, b]);
    await userEvent.click(root.querySelector('.p2d-target[data-target="fill"]') as HTMLElement);
    await userEvent.click(face(".p2d-palette", "Red"));
    expect(styles(a, b).map((s) => s?.fillStyle)).toEqual(["#e03131", "#e03131"]);
    expect(styles(c)[0]?.fillStyle).toBeUndefined();
    drawing.undo();
    expect(styles(a, b).map((s) => s?.fillStyle)).toEqual([undefined, undefined]);
  });
});

describe("the keys while several shapes are selected", () => {
  it("removes every selected shape with Delete, with one Undo", () => {
    const { drawing, a, b, c, target } = setup();
    drawing.select([a, c]);
    press(target, "Delete");
    expect(idsOf(drawing)).toEqual([b]);
    drawing.undo();
    expect(idsOf(drawing)).toEqual([a, b, c]);
  });

  it("moves every selected shape with the arrow keys, 10 with Shift, with one Undo for each key", () => {
    const { drawing, a, b, c, boxes, target } = setup();
    const before = boxes(a, b, c) as number[][];
    const shift = ([x = 0, y = 0, w = 0, h = 0]: number[] = [], dx: number, dy: number) => [
      x + dx,
      y + dy,
      w,
      h,
    ];
    const shifted = (dx: number, dy: number) => [
      shift(before[0], dx, dy),
      shift(before[1], dx, dy),
      before[2],
    ];
    drawing.select([a, b]);
    press(target, "ArrowRight");
    expect(boxes(a, b, c)).toEqual(shifted(1, 0));
    drawing.select([a, b]);
    press(target, "ArrowDown", { shiftKey: true });
    expect(boxes(a, b, c)).toEqual(shifted(1, 10));
    drawing.undo();
    expect(boxes(a, b, c)).toEqual(shifted(1, 0));
    drawing.undo();
    expect(boxes(a, b, c)).toEqual(before);
  });

  it("makes every selected shape bigger with ] and smaller with [, with one Undo for each key", () => {
    const { drawing, a, b, c, boxes, target } = setup();
    const before = boxes(a, b, c);
    drawing.select([a, b]);
    const together = drawing.selection.bounds as DOMRectReadOnly;
    press(target, "]");
    const grown = drawing.selection.bounds as DOMRectReadOnly;
    expect(grown.width).toBeCloseTo(together.width * 1.1);
    expect(grown.height).toBeCloseTo(together.height * 1.1);
    expect(grown.x + grown.width / 2).toBeCloseTo(together.x + together.width / 2);
    expect(grown.y + grown.height / 2).toBeCloseTo(together.y + together.height / 2);
    const after = boxes(a, b, c);
    expect(after[0]?.[2]).toBeCloseTo((before[0]?.[2] as number) * 1.1);
    expect(after[1]?.[2]).toBeCloseTo((before[1]?.[2] as number) * 1.1);
    expect(after[2]).toEqual(before[2]);

    drawing.select([a, b]);
    press(target, "[");
    expect(drawing.selection.bounds?.width).toBeCloseTo(together.width);
    drawing.undo();
    drawing.undo();
    expect(boxes(a, b, c)).toEqual(before);
  });

  describe("Ctrl+A and Meta+A", () => {
    it("switch to the select tool and select every shape that is not hidden or locked", () => {
      const { app, drawing, a, b, c, target } = setup();
      app.tool = "pen";
      drawing.update([{ id: b, hidden: true }]);
      drawing.update([{ id: c, locked: true }]);
      addShape(drawing, "M10 10L50 50", { strokeStyle: "#000", lineWidth: 2 });
      const last = idsOf(drawing).at(-1) as string;
      press(target, "a", { ctrlKey: true });
      expect(app.tool).toBe("select");
      expect([...drawing.selection.ids].sort()).toEqual([a, last].sort());

      app.tool = "pen";
      drawing.select([]);
      press(target, "a", { metaKey: true });
      expect(app.tool).toBe("select");
      expect([...drawing.selection.ids].sort()).toEqual([a, last].sort());
    });

    it("select every shape when none is hidden or locked", () => {
      const { app, drawing, a, b, c, target } = setup();
      app.tool = "line";
      press(target, "a", { ctrlKey: true });
      expect(app.tool).toBe("select");
      expect([...drawing.selection.ids].sort()).toEqual([a, b, c].sort());
    });

    it("do nothing while a text field has the focus", () => {
      const { app, drawing, a, root } = setup();
      app.tool = "pen";
      drawing.select([a]);
      const field = document.createElement("input");
      root.append(field);
      later(() => field.remove());
      field.focus();
      press(field, "a", { ctrlKey: true });
      press(field, "a", { metaKey: true });
      expect(app.tool).toBe("pen");
      expect(drawing.selection.ids).toEqual([a]);
    });

    it("do nothing while the app is disabled", () => {
      const { app, drawing, a, target } = setup();
      app.tool = "pen";
      drawing.select([a]);
      app.disabled = true;
      press(target, "a", { ctrlKey: true });
      press(target, "a", { metaKey: true });
      expect(app.tool).toBe("pen");
      expect(drawing.selection.ids).toEqual([a]);
    });
  });
});
