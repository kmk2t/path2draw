import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { mountAppWithLayers } from "../../testing/app-layers-mount.ts";
import { idsOf, shapeOf } from "../../testing/shapes.ts";
import { axeViolations } from "../../testing/ui.ts";

function setup(shapes: Record<string, string[]>, options: DrawingAppOptions = {}) {
  const parts = mountAppWithLayers(options);
  const { drawing, root } = parts;
  Object.entries(shapes).forEach(([id, groups], i) => {
    const x = 40 + i * 12;
    drawing.update([
      {
        id,
        d: `M${x} ${x}Q${x + 30} ${x} ${x + 60} ${x + 40}`,
        style: { strokeStyle: "#1f2328", lineWidth: 5 },
        ...(groups.length > 0 && { groups }),
      },
    ]);
  });
  const layers = root.querySelector<HTMLElement>(".p2d-layers") as HTMLElement;
  const list = layers.querySelector<HTMLElement>(".p2d-layer-list") as HTMLElement;
  const rows = () => [...layers.querySelectorAll<HTMLLIElement>(".p2d-layer-row")];
  const names = () => rows().map((r) => r.getAttribute("aria-label"));
  const row = (name: string) =>
    rows().find((r) => r.getAttribute("aria-label") === name) as HTMLLIElement;
  const button = (name: string, label: string) =>
    row(name).querySelector<HTMLButtonElement>(
      `:scope > button[aria-label="${label}"], :scope > .p2d-layer-line > button[aria-label="${label}"]`,
    ) as HTMLButtonElement;
  const expander = (name: string) =>
    row(name).querySelector<HTMLButtonElement>("button[aria-expanded]") as HTMLButtonElement;
  const open = (name: string) => userEvent.click(expander(name));
  const press = (name: string, init: Parameters<typeof userEvent.click>[1] = {}) =>
    userEvent.click(row(name).querySelector(".p2d-layer-name") as Element, init);
  const current = () => rows().flatMap((r) => (r.ariaCurrent ? r.getAttribute("aria-label") : []));
  return { ...parts, layers, list, rows, names, row, button, expander, open, press, current };
}

const focused = () => document.activeElement?.getAttribute("aria-label");

const strokes = (n: number, groups: string[]) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`s${i}`, groups]));

const PAIR = { a: [], b: ["g"], c: ["g"], d: [] };
const NESTED = { a: [], b: ["out"], c: ["out", "in"], d: ["out", "in"] };

function pointer(target: Element, type: string, clientY: number) {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      isPrimary: true,
      pointerType: "touch",
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: target.getBoundingClientRect().left + 4,
      clientY,
    }),
  );
}

function dragRow(row: Element, toY: number) {
  const grip = row.querySelector(".p2d-layer-grip") as Element;
  const { top, height } = grip.getBoundingClientRect();
  pointer(grip, "pointerdown", top + height / 2);
  pointer(grip, "pointermove", toY);
  pointer(grip, "pointerup", toY);
}

describe("the groups in the list of shapes", () => {
  it("shows a group of 20 strokes as one closed row, without rows for its strokes", () => {
    const { rows, names, expander, row } = setup(strokes(20, ["word"]));
    expect(names()).toEqual(["Group"]);
    expect(rows()).toHaveLength(1);
    expect(expander("Group").getAttribute("aria-expanded")).toBe("false");
    expect(expander("Group").getAttribute("aria-label")).toBe("Show the shapes in it");
    const thumb = row("Group").querySelector<HTMLCanvasElement>("canvas") as HTMLCanvasElement;
    const { data } = (thumb.getContext("2d") as CanvasRenderingContext2D).getImageData(
      0,
      0,
      thumb.width,
      thumb.height,
    );
    expect(data.some((value, i) => i % 4 === 0 && value < 100 && data[i + 3] === 255)).toBe(true);
  });

  it("opens and closes with its button, and shows its shapes one step in", async () => {
    const { rows, names, expander, open, row } = setup(PAIR);
    await open("Group");
    expect(expander("Group").getAttribute("aria-expanded")).toBe("true");
    expect(expander("Group").getAttribute("aria-label")).toBe("Hide the shapes in it");
    expect(names()).toEqual(["Shape 4", "Group", "Shape 3", "Shape 2", "Shape 1"]);
    const inner = row("Shape 3");
    expect(inner.parentElement?.closest("li")).toBe(row("Group"));
    expect(inner.getBoundingClientRect().left).toBeGreaterThan(
      row("Group").getBoundingClientRect().left + 8,
    );
    await open("Group");
    expect(rows()).toHaveLength(3);
  });

  it("opens with → and closes with ←, which goes to the group from a row in it", async () => {
    const { drawing, names, expander, row } = setup(PAIR);
    const before = drawing.toJSON();
    row("Group").focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(expander("Group").getAttribute("aria-expanded")).toBe("true");
    await userEvent.keyboard("{ArrowRight}");
    expect(focused()).toBe("Group");
    await userEvent.keyboard("{ArrowDown}");
    expect(focused()).toBe("Shape 3");
    await userEvent.keyboard("{ArrowLeft}");
    expect(focused()).toBe("Group");
    await userEvent.keyboard("{ArrowLeft}");
    expect(names()).toEqual(["Shape 4", "Group", "Shape 1"]);
    expect(focused()).toBe("Group");
    await userEvent.keyboard("{ArrowDown}");
    expect(focused()).toBe("Shape 1");
    expect(drawing.toJSON()).toEqual(before);
  });

  it("selects the whole group from its row, and one shape from a row in it", async () => {
    const { drawing, press, open, current } = setup(PAIR);
    await press("Group");
    expect([...drawing.selection.ids].sort()).toEqual(["b", "c"]);
    expect(current()).toEqual(["Group"]);
    await open("Group");
    await press("Shape 2");
    expect(drawing.selection.ids).toEqual(["b"]);
    expect(current()).toEqual(["Shape 2"]);
  });

  it("opens up to the row of a shape selected alone, and can be closed again", async () => {
    const { drawing, names, current, open } = setup(NESTED);
    drawing.select(["b", "c", "d"]);
    expect(names()).toEqual(["Group 1", "Shape 1"]);
    drawing.select(["c"]);
    expect(names()).toEqual(["Group 1", "Group 2", "Shape 4", "Shape 3", "Shape 2", "Shape 1"]);
    expect(current()).toEqual(["Shape 3"]);
    await open("Group 1");
    expect(names()).toEqual(["Group 1", "Shape 1"]);
  });

  it("nests a group in a group", async () => {
    const { names, open, row, press, drawing } = setup(NESTED);
    expect(names()).toEqual(["Group 1", "Shape 1"]);
    await open("Group 1");
    expect(names()).toEqual(["Group 1", "Group 2", "Shape 2", "Shape 1"]);
    await open("Group 2");
    expect(row("Shape 4").parentElement?.closest("li")).toBe(row("Group 2"));
    expect(row("Group 2").parentElement?.closest("li")).toBe(row("Group 1"));
    await press("Group 2");
    expect([...drawing.selection.ids].sort()).toEqual(["c", "d"]);
  });

  for (const [what, label, flag] of [
    ["hides", "Hide", "hidden"],
    ["locks", "Lock", "locked"],
  ] as const) {
    it(`${what} every shape of the group with its button, as one step of Undo`, async () => {
      const { drawing, button } = setup(PAIR);
      const flags = () => ["a", "b", "c"].map((id) => !!shapeOf(drawing, id)?.[flag]);
      await userEvent.click(button("Group", label));
      expect(flags()).toEqual([false, true, true]);
      expect(button("Group", label).getAttribute("aria-pressed")).toBe("true");
      drawing.undo();
      expect(flags()).toEqual([false, false, false]);
    });
  }

  it("deletes every shape of the group, as one step of Undo", async () => {
    const { drawing, button } = setup(PAIR);
    await userEvent.click(button("Group", "Delete"));
    expect(idsOf(drawing)).toEqual(["a", "d"]);
    drawing.undo();
    expect(idsOf(drawing)).toEqual(["a", "b", "c", "d"]);
  });

  it("moves the whole group with Alt+↑ and by dragging, as one step of Undo", async () => {
    const { drawing, row, layers } = setup(PAIR);
    row("Group").focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(idsOf(drawing)).toEqual(["a", "d", "b", "c"]);
    expect(focused()).toBe("Group");
    expect(layers.querySelector("[aria-live]")?.textContent).toBe("Group moved to position 1 of 3");
    drawing.undo();
    expect(idsOf(drawing)).toEqual(["a", "b", "c", "d"]);

    dragRow(row("Group"), row("Shape 1").getBoundingClientRect().bottom);
    expect(idsOf(drawing)).toEqual(["b", "c", "a", "d"]);
    drawing.undo();
    expect(idsOf(drawing)).toEqual(["a", "b", "c", "d"]);
  });

  it("keeps a row in its group when it is dragged out of it", async () => {
    const { drawing, row, open, list } = setup(PAIR);
    await open("Group");
    dragRow(row("Shape 2"), list.getBoundingClientRect().top);
    expect(idsOf(drawing)).toEqual(["a", "c", "b", "d"]);
    expect(shapeOf(drawing, "b")?.groups).toEqual(["g"]);
    drawing.undo();

    dragRow(row("Shape 3"), list.getBoundingClientRect().bottom);
    expect(idsOf(drawing)).toEqual(["a", "c", "b", "d"]);
    expect(shapeOf(drawing, "c")?.groups).toEqual(["g"]);
    drawing.undo();
    row("Shape 3").focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(idsOf(drawing)).toEqual(["a", "b", "c", "d"]);
  });

  it("does not let a row from outside into an open group", async () => {
    const { drawing, row, open } = setup(PAIR);
    await open("Group");
    const { top, height } = row("Shape 3").getBoundingClientRect();
    dragRow(row("Shape 4"), top + height / 2);
    expect(shapeOf(drawing, "d")?.groups).toBeUndefined();
    expect(["abcd", "adbc"]).toContain(idsOf(drawing).join(""));
  });

  it("shows a group with other shapes between once, at its top shape", () => {
    const { names } = setup({ a: ["g"], b: [], c: ["g"], d: [] });
    expect(names()).toEqual(["Shape 4", "Group", "Shape 2"]);
  });

  it("shows a group of one shape as a plain row", () => {
    const { drawing, names, layers } = setup(PAIR);
    drawing.remove(["c"]);
    expect(names()).toEqual(["Shape 3", "Shape 2", "Shape 1"]);
    expect(layers.querySelector("[aria-expanded]")).toBeNull();
    drawing.undo();
    expect(names()).toEqual(["Shape 4", "Group", "Shape 1"]);
  });

  it("selects the rows in between with Shift, and adds or takes out a group with Ctrl", async () => {
    const { drawing, press, current } = setup(PAIR);
    const ids = () => [...drawing.selection.ids].sort();
    await press("Shape 4");
    await press("Shape 1", { modifiers: ["Shift"] });
    expect(ids()).toEqual(["a", "b", "c", "d"]);
    await press("Group", { modifiers: ["Meta"] });
    expect(ids()).toEqual(["a", "d"]);
    await press("Group", { modifiers: ["Meta"] });
    expect(ids()).toEqual(["a", "b", "c", "d"]);
    expect(current()).toEqual(["Shape 4", "Group", "Shape 1"]);
  });

  it("selects only the rows in sight with Shift across the row of an open group", async () => {
    const { drawing, press, open } = setup(PAIR);
    await open("Group");
    await press("Shape 4");
    await press("Shape 3", { modifiers: ["Shift"] });
    expect([...drawing.selection.ids].sort()).toEqual(["c", "d"]);
  });

  it("moves a group with other shapes between as one block", async () => {
    const { drawing, row } = setup({ a: ["g"], b: [], c: ["g"], d: [] });
    row("Group").focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(idsOf(drawing)).toEqual(["b", "d", "a", "c"]);
    drawing.undo();
    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(idsOf(drawing)).toEqual(["a", "c", "b", "d"]);
  });

  it("moves the focus to the row below when a delete ends the group", async () => {
    const { row, open } = setup(PAIR);
    await open("Group");
    row("Shape 3").focus();
    await userEvent.keyboard("{Delete}");
    expect(focused()).toBe("Shape 2");
  });

  it("names the rows and the button in Japanese", async () => {
    const { names, expander, open } = setup(PAIR, { lang: "ja" });
    expect(names()).toEqual(["図形 4", "グループ", "図形 1"]);
    expect(expander("グループ").getAttribute("aria-label")).toBe("中を開く");
    await open("グループ");
    expect(expander("グループ").getAttribute("aria-label")).toBe("中を閉じる");
  });

  it("has no accessibility violations with open groups", async () => {
    const { layers, open } = setup(NESTED);
    await open("Group 1");
    await open("Group 2");
    expect(await axeViolations(layers)).toEqual([]);
  });
});
// 時間を測るための一時的な行
