import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { mountAppWithLayers } from "../../testing/app-layers-mount.ts";
import { addShape, idsOf, shapeOf } from "../../testing/shapes.ts";

type Keys = { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean };

function setup(shapes = 6) {
  const parts = mountAppWithLayers();
  const { drawing, root } = parts;
  for (let i = 0; i < shapes; i++) {
    addShape(drawing, `M${40 + i * 8} 40Q${70 + i * 8} 40 ${100 + i * 8} 120`, {
      strokeStyle: "#1f2328",
      lineWidth: 5,
    });
  }
  const ids = idsOf(drawing);
  const rows = () => [...root.querySelectorAll<HTMLLIElement>(".p2d-layer-row")];
  const row = (n: number) => rows().find((r) => r.getAttribute("aria-label") === `Shape ${n}`)!;
  const click = (n: number, keys: Keys = {}) =>
    row(n)
      .querySelector(".p2d-layer-name")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...keys }));
  const current = () =>
    rows()
      .filter((r) => r.getAttribute("aria-current") === "true")
      .map((r) => r.getAttribute("aria-label"));
  const selected = () => [...drawing.selection.ids].sort();
  const ofShapes = (...numbers: number[]) => numbers.map((n) => ids[n - 1] as string).sort();
  return { ...parts, ids, rows, row, click, current, selected, ofShapes };
}

describe("selecting several shapes in the list", () => {
  it("selects one shape with a plain click, and only that one", async () => {
    const { row, selected, ofShapes, drawing } = setup();
    drawing.select([drawing.shapes[0]?.id as string, drawing.shapes[1]?.id as string]);
    await userEvent.click(row(3).querySelector(".p2d-layer-name") as Element);
    expect(selected()).toEqual(ofShapes(3));
  });

  it("selects the rows from the last row pressed without Shift to the row pressed with Shift", () => {
    const { click, selected, ofShapes } = setup();
    click(2);
    click(5, { shiftKey: true });
    expect(selected()).toEqual(ofShapes(2, 3, 4, 5));
    click(1, { shiftKey: true });
    expect(selected()).toEqual(ofShapes(1, 2));
    click(2, { shiftKey: true });
    expect(selected()).toEqual(ofShapes(2));
  });

  it("keeps the first row as the start of the range while Shift is held", () => {
    const { click, selected, ofShapes } = setup();
    click(3);
    click(5, { shiftKey: true });
    click(6, { shiftKey: true });
    expect(selected()).toEqual(ofShapes(3, 4, 5, 6));
  });

  it("takes a row pressed with Ctrl as the start of the next range", () => {
    const { click, selected, ofShapes } = setup();
    click(1);
    click(3, { ctrlKey: true });
    click(5, { shiftKey: true });
    expect(selected()).toEqual(ofShapes(3, 4, 5));
  });

  it("starts the range at the selected shape after a selection made outside the list", () => {
    const { click, selected, ofShapes, drawing } = setup();
    click(1);
    drawing.select(ofShapes(4));
    click(6, { shiftKey: true });
    expect(selected()).toEqual(ofShapes(4, 5, 6));
  });

  it("selects the row alone with Shift while nothing is selected", () => {
    const { click, selected, ofShapes, drawing } = setup();
    click(2);
    drawing.select([]);
    click(4, { shiftKey: true });
    expect(selected()).toEqual(ofShapes(4));
    click(6, { shiftKey: true });
    expect(selected()).toEqual(ofShapes(4, 5, 6));
  });

  it("adds a row to the selection with Ctrl+click and takes it off with a second one", () => {
    const { click, selected, ofShapes } = setup();
    click(1);
    click(3, { ctrlKey: true });
    click(5, { ctrlKey: true });
    expect(selected()).toEqual(ofShapes(1, 3, 5));
    click(3, { ctrlKey: true });
    expect(selected()).toEqual(ofShapes(1, 5));
  });

  it("does the same with Meta+click", () => {
    const { click, selected, ofShapes } = setup();
    click(2);
    click(4, { metaKey: true });
    expect(selected()).toEqual(ofShapes(2, 4));
    click(2, { metaKey: true });
    expect(selected()).toEqual(ofShapes(4));
  });

  it("selects with Enter and Space, with Shift and with Ctrl or Meta as well as with a click", async () => {
    const { row, selected, ofShapes } = setup();
    row(2).focus();
    await userEvent.keyboard("{Enter}");
    expect(selected()).toEqual(ofShapes(2));
    row(5).focus();
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    expect(selected()).toEqual(ofShapes(2, 3, 4, 5));
    row(1).focus();
    await userEvent.keyboard("{Control>} {/Control}");
    expect(selected()).toEqual(ofShapes(1, 2, 3, 4, 5));
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    expect(selected()).toEqual(ofShapes(2, 3, 4, 5));
    row(6).focus();
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
    expect(selected()).toEqual(ofShapes(2, 3, 4, 5, 6));
    row(3).focus();
    await userEvent.keyboard("{Shift>} {/Shift}");
    expect(selected()).toEqual(ofShapes(3, 4, 5, 6));
  });

  it("marks every selected row with aria-current and no row with aria-selected", () => {
    const { click, current, rows, drawing, ofShapes } = setup();
    click(2);
    click(4, { shiftKey: true });
    expect(current()).toEqual(["Shape 4", "Shape 3", "Shape 2"]);
    expect(rows().filter((r) => r.hasAttribute("aria-current"))).toHaveLength(3);
    expect(rows().some((r) => r.hasAttribute("aria-selected"))).toBe(false);

    drawing.select(ofShapes(1, 6));
    expect(current()).toEqual(["Shape 6", "Shape 1"]);
    drawing.select([]);
    expect(current()).toEqual([]);
    expect(rows().some((r) => r.hasAttribute("aria-selected"))).toBe(false);
  });

  describe("the keys of a row while several shapes are selected", () => {
    const several = () => {
      const made = setup();
      made.drawing.select(made.ofShapes(2, 3, 4));
      return made;
    };

    it("hides only the shape of the row with H", async () => {
      const { row, drawing, ids } = several();
      row(3).focus();
      await userEvent.keyboard("h");
      expect(shapeOf(drawing, ids[2] as string)?.hidden).toBe(true);
      expect(shapeOf(drawing, ids[1] as string)?.hidden).toBeUndefined();
      expect(shapeOf(drawing, ids[3] as string)?.hidden).toBeUndefined();
    });

    it("locks only the shape of the row with L", async () => {
      const { row, drawing, ids } = several();
      row(3).focus();
      await userEvent.keyboard("l");
      expect(shapeOf(drawing, ids[2] as string)?.locked).toBe(true);
      expect(shapeOf(drawing, ids[1] as string)?.locked).toBeUndefined();
      expect(shapeOf(drawing, ids[3] as string)?.locked).toBeUndefined();
    });

    it("deletes only the shape of the row with Delete", async () => {
      const { row, drawing, ids } = several();
      row(3).focus();
      await userEvent.keyboard("{Delete}");
      expect(idsOf(drawing)).toEqual(ids.filter((id) => id !== ids[2]));
    });

    it("moves only the shape of the row with Alt+Up and Alt+Down", async () => {
      const { row, drawing, ids } = several();
      row(3).focus();
      await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
      expect(idsOf(drawing)).toEqual([ids[0], ids[1], ids[3], ids[2], ids[4], ids[5]]);
      await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
      await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
      expect(idsOf(drawing)).toEqual([ids[0], ids[2], ids[1], ids[3], ids[4], ids[5]]);
    });
  });
});
// 時間を測るための一時的な行
