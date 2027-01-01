import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { dragOn, mountAppWithLayers, press, theme } from "../../testing/app-layers-mount.ts";
import { $, frames, openPage } from "../../testing/page.ts";
import { addShape, idsOf, shapeOf } from "../../testing/shapes.ts";
import { bestOfRounds, ROWS_UPDATE_LIMITS } from "../../testing/speed.ts";
import { axeViolations, later, openLayers } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";
import html from "./index.html?raw";

const COLORS = ["#1f2328", "#e03131", "#f08c00", "#2f9e44", "#1c7ed6"];

const curveD = (x: number) => `M${x} ${x}Q${x + 30} ${x} ${x + 60} ${x + 40}`;

function setup(shapes = 5, options: DrawingAppOptions = {}) {
  const parts = mountAppWithLayers(options);
  const { drawing, root } = parts;
  for (let i = 0; i < shapes; i++) {
    addShape(drawing, curveD(40 + i * 8), {
      strokeStyle: COLORS[i % COLORS.length] as string,
      lineWidth: 5,
    });
  }
  const layers = root.querySelector<HTMLElement>(".p2d-layers") as HTMLElement;
  const rows = () => [...layers.querySelectorAll<HTMLLIElement>(".p2d-layer-row")];
  const names = () => rows().map((r) => r.querySelector(".p2d-layer-name")?.textContent);
  const row = (name: string) =>
    rows().find((r) => r.getAttribute("aria-label") === name) as HTMLLIElement;
  const button = (name: string, label: string) =>
    row(name).querySelector<HTMLButtonElement>(
      `button[aria-label="${label}"]`,
    ) as HTMLButtonElement;
  const status = () => layers.querySelector("[aria-live]")?.textContent;
  return { ...parts, layers, rows, names, row, button, status };
}

function pointer(target: Element, type: string, clientY: number, pointerType: string) {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      isPrimary: true,
      pointerType,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: target.getBoundingClientRect().left + 4,
      clientY,
    }),
  );
}

const middle = (element: Element) => {
  const r = element.getBoundingClientRect();
  return r.top + r.height / 2;
};

function startDrag(rowElement: Element, pointerType: string): Element {
  const grip = rowElement.querySelector(".p2d-layer-grip") as Element;
  pointer(grip, "pointerdown", middle(grip), pointerType);
  return grip;
}

function dragRow(rowElement: Element, toY: number, pointerType: string): void {
  const grip = startDrag(rowElement, pointerType);
  const from = middle(grip);
  pointer(grip, "pointermove", (from + toY) / 2, pointerType);
  pointer(grip, "pointermove", toY, pointerType);
  pointer(grip, "pointerup", toY, pointerType);
}

const focused = () => document.activeElement?.getAttribute("aria-label");

const thumbOf = (row: Element) =>
  row.querySelector<HTMLCanvasElement>("canvas.p2d-layer-thumb") as HTMLCanvasElement;

describe("the list of shapes of the app", () => {
  it("shows one row for each shape, the top one first, named from the bottom", () => {
    const { layers, rows, names, drawing, container } = setup(3);
    expect(layers.closest(".p2d-app-side")?.closest(".p2d-app")?.parentElement).toBe(container);
    expect(layers.querySelector(".p2d-layers-title")?.textContent).toBe("Layers");
    // Safari drops the list role of a list with `list-style: none` unless it is written
    expect(layers.querySelector("ul")?.getAttribute("role")).toBe("list");
    expect(names()).toEqual(["Shape 3", "Shape 2", "Shape 1"]);
    expect(rows().map((r) => r.querySelectorAll("button").length)).toEqual([3, 3, 3]);

    addShape(drawing, curveD(0), { strokeStyle: "#000" });
    expect(names()).toEqual(["Shape 4", "Shape 3", "Shape 2", "Shape 1"]);
  });

  it("draws a 32 by 32 picture of each shape for the pixel ratio of the screen", () => {
    const { rows } = setup(2);
    for (const r of rows()) {
      const thumb = thumbOf(r);
      expect(thumb.getBoundingClientRect().width).toBe(32);
      expect(thumb.getBoundingClientRect().height).toBe(32);
      expect(thumb.width).toBe(Math.round(32 * devicePixelRatio));
      const pixels = (thumb.getContext("2d") as CanvasRenderingContext2D).getImageData(
        0,
        0,
        thumb.width,
        thumb.height,
      ).data;
      let colored = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if ((pixels[i] as number) < 200 || (pixels[i + 1] as number) < 200) colored++;
      }
      expect(colored).toBeGreaterThan(0);
    }
  });

  it("draws the dash of a shape in its picture, and nothing of it leaks to the next shape", () => {
    const { drawing, rows } = setup(0);
    const line = "M0 300L800 300";
    addShape(drawing, line, { strokeStyle: "#000", lineWidth: 60 });
    addShape(drawing, line, {
      strokeStyle: "#000",
      lineWidth: 60,
      lineDash: [200, 200],
      lineDashOffset: 100,
    });
    addShape(drawing, line, { strokeStyle: "#000", lineWidth: 60 });
    const inked = rows().map((r) => {
      const thumb = thumbOf(r);
      const { data } = (thumb.getContext("2d") as CanvasRenderingContext2D).getImageData(
        0,
        0,
        thumb.width,
        thumb.height,
      );
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if ((data[i + 3] as number) > 200 && (data[i] as number) < 100) count++;
      }
      return count;
    });
    const [top, dashed, bottom] = inked as [number, number, number];
    expect(dashed).toBeGreaterThan(0);
    expect(dashed).toBeLessThan(top * 0.8);
    expect(top).toBe(bottom);
  });

  it('says "Nothing drawn yet" while there is no shape', () => {
    const { layers, drawing, rows } = setup(0);
    const empty = layers.querySelector<HTMLElement>(".p2d-layers-empty") as HTMLElement;
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toBe("Nothing drawn yet");
    addShape(drawing, curveD(0), { strokeStyle: "#000" });
    expect(empty.hidden).toBe(true);
    expect(rows()).toHaveLength(1);
    drawing.undo();
    expect(empty.hidden).toBe(false);
    expect(rows()).toHaveLength(0);
  });

  it("selects the shape of a pressed row, and marks the row of the selected shape", async () => {
    const { drawing, row } = setup();
    await userEvent.click(row("Shape 2").querySelector(".p2d-layer-name") as Element);
    expect(drawing.selection.ids).toEqual([idsOf(drawing)[1]]);
    expect(row("Shape 2").getAttribute("aria-current")).toBe("true");

    drawing.select([idsOf(drawing)[4] as string]);
    expect(row("Shape 2").hasAttribute("aria-current")).toBe(false);
    expect(row("Shape 5").getAttribute("aria-current")).toBe("true");
  });

  it("hides and shows a shape with its button, and Undo brings the flag back", async () => {
    const { drawing, row, button } = setup();
    const id = idsOf(drawing)[2] as string;
    const hide = button("Shape 3", "Hide");
    expect(hide.getAttribute("aria-pressed")).toBe("false");
    expect(hide.title).toBe("Hide");

    await userEvent.click(hide);
    expect(shapeOf(drawing, id)).toMatchObject({ hidden: true });
    expect(shapeOf(drawing, id)?.locked).toBeUndefined();
    expect(hide.getAttribute("aria-pressed")).toBe("true");
    expect(hide.title).toBe("Show");
    expect(row("Shape 3").hasAttribute("data-hidden")).toBe(true);

    drawing.undo();
    expect(shapeOf(drawing, id)?.hidden).toBeUndefined();
    expect(shapeOf(drawing, id)?.locked).toBeUndefined();
    expect(hide.getAttribute("aria-pressed")).toBe("false");
    expect(row("Shape 3").hasAttribute("data-hidden")).toBe(false);
  });

  it("locks and unlocks a shape with its button, and Undo brings the flag back", async () => {
    const { drawing, row, button } = setup();
    const id = idsOf(drawing)[0] as string;
    const lock = button("Shape 1", "Lock");

    await userEvent.click(lock);
    expect(shapeOf(drawing, id)).toMatchObject({ locked: true });
    expect(shapeOf(drawing, id)?.hidden).toBeUndefined();
    expect(lock.getAttribute("aria-pressed")).toBe("true");
    expect(lock.title).toBe("Unlock");
    expect(row("Shape 1").hasAttribute("data-locked")).toBe(true);

    await userEvent.click(lock);
    expect(shapeOf(drawing, id)?.hidden).toBeUndefined();
    expect(shapeOf(drawing, id)?.locked).toBeUndefined();
    drawing.undo();
    expect(shapeOf(drawing, id)).toMatchObject({ locked: true });
    expect(shapeOf(drawing, id)?.hidden).toBeUndefined();
  });

  it("cannot select a hidden or a locked shape from its row", async () => {
    const { drawing, row } = setup();
    drawing.update([{ id: idsOf(drawing)[1] as string, hidden: true }]);
    drawing.update([{ id: idsOf(drawing)[2] as string, locked: true }]);
    await userEvent.click(row("Shape 2").querySelector(".p2d-layer-name") as Element);
    expect(drawing.selection.ids).toEqual([]);
    await userEvent.click(row("Shape 3").querySelector(".p2d-layer-name") as Element);
    expect(drawing.selection.ids).toEqual([]);
    expect(getComputedStyle(row("Shape 3")).cursor).toBe("default");
    expect(getComputedStyle(row("Shape 4")).cursor).toBe("pointer");
  });

  it("deletes a shape with its button, and Undo brings it back", async () => {
    const { drawing, names, button } = setup(3);
    const id = idsOf(drawing)[1];
    await userEvent.click(button("Shape 2", "Delete"));
    expect(idsOf(drawing)).not.toContain(id);
    expect(names()).toEqual(["Shape 2", "Shape 1"]);
    drawing.undo();
    expect(idsOf(drawing)[1]).toBe(id);
    expect(names()).toEqual(["Shape 3", "Shape 2", "Shape 1"]);
  });

  it("lets Tab into the list once, at one row, and moves the focus with ↑, ↓, Home and End", async () => {
    const { root, rows, row } = setup();
    const tabbable = [
      ...root.querySelectorAll<HTMLElement>("button, input, select, textarea, [tabindex]"),
    ].filter((e) => e.tabIndex >= 0 && !e.matches(":disabled") && e.checkVisibility());
    const firstRow = rows().find((r) => r.tabIndex === 0) as HTMLElement;
    const before = tabbable[tabbable.indexOf(firstRow) - 1] as HTMLElement;

    expect(rows().filter((r) => r.tabIndex === 0)).toHaveLength(1);
    before.focus();
    await userEvent.tab();
    expect(focused()).toBe(firstRow.getAttribute("aria-label"));
    await userEvent.keyboard("{Home}");
    expect(focused()).toBe("Shape 5");

    await userEvent.keyboard("{ArrowDown}");
    expect(focused()).toBe("Shape 4");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(focused()).toBe("Shape 2");
    await userEvent.keyboard("{ArrowUp}");
    expect(focused()).toBe("Shape 3");
    await userEvent.keyboard("{End}");
    expect(focused()).toBe("Shape 1");
    await userEvent.keyboard("{Home}");
    expect(focused()).toBe("Shape 5");
    await userEvent.keyboard("{ArrowUp}");
    expect(focused()).toBe("Shape 5");

    row("Shape 3").focus();
    expect(rows().filter((r) => r.tabIndex === 0)).toEqual([row("Shape 3")]);
    const tabbableButtons = [...row("Shape 3").querySelectorAll("button")].every(
      (b) => b.tabIndex === 0,
    );
    expect(tabbableButtons).toBe(true);
    const others = [...row("Shape 4").querySelectorAll("button")].every((b) => b.tabIndex === -1);
    expect(others).toBe(true);
  });

  it("moves a shape with Alt+↑ and Alt+↓, keeps the focus on its row and reads where it went", async () => {
    const { drawing, row, status } = setup();
    const id = idsOf(drawing)[2] as string;
    row("Shape 3").focus();

    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(idsOf(drawing).indexOf(id)).toBe(3);
    expect(focused()).toBe("Shape 4");
    expect(status()).toBe("Shape 3 moved to position 2 of 5");

    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(idsOf(drawing).indexOf(id)).toBe(1);
    expect(focused()).toBe("Shape 2");
    expect(status()).toBe("Shape 3 moved to position 4 of 5");

    drawing.undo();
    expect(idsOf(drawing).indexOf(id)).toBe(2);
  });

  it("does nothing with Alt+↑ on the top row", async () => {
    const { drawing, row } = setup(3);
    const before = idsOf(drawing);
    row("Shape 3").focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(idsOf(drawing)).toEqual(before);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(drawing.shapes).toHaveLength(2);
  });

  it("selects with Enter and Space, hides with H, locks with L and deletes with Delete", async () => {
    const { drawing, row } = setup();
    const third = idsOf(drawing)[2] as string;
    row("Shape 3").focus();
    await userEvent.keyboard("{Enter}");
    expect(drawing.selection.ids).toEqual([third]);
    drawing.select([]);
    await userEvent.keyboard(" ");
    expect(drawing.selection.ids).toEqual([third]);

    await userEvent.keyboard("h");
    expect(shapeOf(drawing, third)?.hidden).toBe(true);
    await userEvent.keyboard("h");
    expect(shapeOf(drawing, third)?.hidden).toBeUndefined();
    await userEvent.keyboard("l");
    expect(shapeOf(drawing, third)?.locked).toBe(true);
    expect(focused()).toBe("Shape 3");

    await userEvent.keyboard("{Delete}");
    expect(idsOf(drawing)).not.toContain(third);
    expect(focused()).toBe("Shape 2");
    await userEvent.keyboard("{Backspace}");
    expect(drawing.shapes).toHaveLength(3);
    expect(focused()).toBe("Shape 1");
  });

  it("takes its keys from the keys of the app, so Delete on a row removes only that shape", async () => {
    const { app, drawing, row } = setup();
    const selected = idsOf(drawing)[4] as string;
    drawing.select([selected]);
    row("Shape 2").focus();
    await userEvent.keyboard("{Delete}");
    expect(drawing.shapes).toHaveLength(4);
    expect(idsOf(drawing)).toContain(selected);
    await userEvent.keyboard("l");
    expect(app.tool).toBe("pen");
  });

  for (const pointerType of ["mouse", "touch"]) {
    it(`reorders by dragging the handle (${pointerType}), as one step of the history`, () => {
      const { drawing, row, status, layers } = setup();
      const before = idsOf(drawing);
      const top = row("Shape 5");
      const grip = startDrag(top, pointerType);
      const y = middle(row("Shape 2")) + 4;
      pointer(grip, "pointermove", y, pointerType);
      const drop = layers.querySelector<HTMLElement>(".p2d-layer-drop") as HTMLElement;
      expect(drop.hidden).toBe(false);
      expect(top.hasAttribute("data-dragging")).toBe(true);
      pointer(grip, "pointerup", y, pointerType);

      expect(drop.hidden).toBe(true);
      expect(top.hasAttribute("data-dragging")).toBe(false);
      expect(idsOf(drawing)).toEqual([before[0], before[4], before[1], before[2], before[3]]);
      expect(status()).toBe("Shape 5 moved to position 4 of 5");
      drawing.undo();
      expect(idsOf(drawing)).toEqual(before);
    });
  }

  it("does not select the shape when its handle is pressed or dragged", async () => {
    const { drawing, row } = setup();
    dragRow(row("Shape 1"), middle(row("Shape 1")), "mouse");
    await userEvent.click(row("Shape 1").querySelector(".p2d-layer-grip") as Element);
    expect(drawing.selection.ids).toEqual([]);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(drawing.shapes).toHaveLength(4);
  });

  it("cancels a drag with Escape, and keeps the order and the selection", () => {
    const { drawing, row, layers } = setup();
    drawing.select([idsOf(drawing)[0] as string]);
    const before = idsOf(drawing);
    const grip = startDrag(row("Shape 5"), "touch");
    const y = middle(row("Shape 1"));
    pointer(grip, "pointermove", y, "touch");
    press(document.body, "Escape");
    expect(layers.querySelector<HTMLElement>(".p2d-layer-drop")?.hidden).toBe(true);
    pointer(grip, "pointerup", y, "touch");
    expect(idsOf(drawing)).toEqual(before);
    expect(drawing.selection.ids).toEqual([before[0]]);
  });

  it("lays out only the rows in sight, with the height that the others will have", async () => {
    const { layers, rows } = setup(60);
    const list = layers.querySelector<HTMLElement>(".p2d-layer-list") as HTMLElement;
    const first = rows()[0] as HTMLElement;
    const last = rows()[59] as HTMLElement;
    const isLaidOut = (row: HTMLElement) =>
      (row.querySelector(".p2d-layer-name") as HTMLElement).checkVisibility({
        contentVisibilityAuto: true,
      });
    await eventually(() => expect(isLaidOut(first)).toBe(true));
    expect(isLaidOut(last)).toBe(false);
    expect(last.offsetHeight).toBe(first.offsetHeight);
    list.scrollTop = list.scrollHeight;
    await eventually(() => expect(isLaidOut(last)).toBe(true));
    expect(last.offsetHeight).toBe(first.offsetHeight);
  });

  it("does not cut off the focus ring of the buttons of a row", () => {
    const { button } = setup(2);
    const hide = button("Shape 1", "Hide");
    hide.focus();
    const row = hide.closest(".p2d-layer-row") as HTMLElement;
    expect(getComputedStyle(row).contentVisibility).toBe("visible");
  });

  it("scrolls the list while a row is dragged to its edge", async () => {
    const { layers, row } = setup(20);
    const list = layers.querySelector<HTMLElement>(".p2d-layer-list") as HTMLElement;
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    const grip = startDrag(row("Shape 20"), "touch");
    pointer(grip, "pointermove", list.getBoundingClientRect().bottom - 4, "touch");
    await eventually(() => expect(list.scrollTop).toBeGreaterThan(40));
    pointer(grip, "pointercancel", list.getBoundingClientRect().bottom - 4, "touch");
  });

  it("keeps the handle for dragging and lets the rest of the list scroll with a finger", () => {
    const { row } = setup(2);
    const first = row("Shape 2");
    expect(getComputedStyle(first.querySelector(".p2d-layer-grip") as Element).touchAction).toBe(
      "none",
    );
    expect(getComputedStyle(first).touchAction).toBe("auto");
  });

  it("updates the rows of 100 shapes in less than 16 ms after one change, without repainting the other pictures", () => {
    const { drawing, layers } = setup(0);
    for (let i = 0; i < 100; i++) {
      addShape(drawing, `M${i * 7} ${i * 5} L${i * 7 + 60} ${i * 5 + 40}`, {
        strokeStyle: COLORS[i % 5] as string,
        lineWidth: 3,
      });
    }
    const rows = [...layers.querySelectorAll(".p2d-layer-row")];
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
    later(() => getContext.mockRestore());
    const tenChanges = (): number[] => {
      const times: number[] = [];
      for (let i = 0; i < 10; i++) {
        const start = performance.now();
        drawing.update([
          {
            id: idsOf(drawing)[50] as string,
            style: { strokeStyle: COLORS[i % 2 ? 1 : 4] as string },
          },
        ]);
        times.push(performance.now() - start);
      }
      return times;
    };
    tenChanges();
    const thumbs = getContext.mock.contexts.filter((c) =>
      (c as HTMLCanvasElement).classList.contains("p2d-layer-thumb"),
    );
    expect(thumbs).toHaveLength(10);
    expect(new Set(thumbs).size).toBe(1);
    expect([...layers.querySelectorAll(".p2d-layer-row")]).toEqual(rows);
    const { median, report } = bestOfRounds("dom", 3, ROWS_UPDATE_LIMITS, tenChanges);
    console.log(`layers update: ${report}`);
    expect(median).toBeLessThan(ROWS_UPDATE_LIMITS.median);
  });

  it("is disabled while the app is", async () => {
    const { app, drawing, layers, row } = setup();
    app.disabled = true;
    const buttons = [...layers.querySelectorAll("li button")];
    expect(buttons.every((b) => b.matches(":disabled"))).toBe(true);
    await userEvent.click(row("Shape 2").querySelector(".p2d-layer-name") as Element);
    expect(drawing.selection.ids).toEqual([]);
    row("Shape 2").focus();
    await userEvent.keyboard("h{Delete}{Alt>}{ArrowUp}{/Alt}");
    expect(drawing.shapes).toHaveLength(5);
    expect(drawing.shapes[1]?.hidden).toBeUndefined();
    expect(drawing.shapes[1]?.locked).toBeUndefined();
    expect(drawing.canUndo).toBe(true);
    const before = idsOf(drawing);
    dragRow(row("Shape 5"), middle(row("Shape 1")), "mouse");
    expect(idsOf(drawing)).toEqual(before);

    app.disabled = false;
    expect(buttons.every((b) => !b.matches(":disabled"))).toBe(true);
  });

  it("uses the words of lang", () => {
    const { layers, names, button, drawing, row } = setup(2, { lang: "ja" });
    expect(layers.querySelector(".p2d-layers-title")?.textContent).toBe("レイヤー");
    expect(names()).toEqual(["図形 2", "図形 1"]);
    expect(button("図形 2", "隠す")).not.toBeNull();
    expect(button("図形 2", "ロック")).not.toBeNull();
    expect(button("図形 2", "削除")).not.toBeNull();
    drawing.update([{ id: idsOf(drawing)[1] as string, hidden: true, locked: true }]);
    expect(button("図形 2", "隠す").title).toBe("表示する");
    expect(button("図形 2", "ロック").title).toBe("ロックを外す");
    expect(row("図形 1")).toBeDefined();
  });

  it("leaves the details of the selected shape out with inspector: false", () => {
    const { drawing, root } = setup(2, { inspector: false });
    drawing.select([idsOf(drawing)[0] as string]);
    expect(root.querySelector(".p2d-inspector")).toBeNull();
  });

  it("leaves the list and its button out with layers: false", () => {
    const { root } = setup(2, { layers: false });
    expect(root.querySelector(".p2d-layers")).toBeNull();
    expect(root.querySelector(".p2d-app-toggle")).toBeNull();
  });

  it("stops following the drawing, and leaves the container as it was, on destroy", () => {
    const { app, container, drawing, rows } = setup(2);
    const kept = rows();
    app.destroy();
    expect(container.childElementCount).toBe(0);
    addShape(drawing, "M0 0 L10 10", { strokeStyle: "#000" });
    expect(kept.every((r) => !r.isConnected)).toBe(true);
    expect(kept).toHaveLength(2);
  });

  describe("the names", () => {
    const drawn = (...kinds: ("pen" | "line" | "rect" | "curve")[]) => {
      const parts = setup(0);
      const { app, drawing, canvas } = parts;
      kinds.forEach((kind, i) => {
        const x = 40 + i * 30;
        const a = [x, 100] as const;
        const b = [x + 60, 140] as const;
        const c = [x + 120, 180] as const;
        if (kind === "curve") addShape(drawing, curveD(x), { strokeStyle: "#000" });
        else {
          app.tool = kind;
          dragOn(canvas, kind === "pen" ? [a, b, c] : [a, c]);
        }
      });
      return parts;
    };

    it("names a shape by its kind: Pen, Line, Rectangle, and Shape for any other", () => {
      const { names } = drawn("pen", "line", "rect", "curve");
      expect(names()).toEqual(["Shape", "Rectangle", "Line", "Pen"]);
    });

    it("names a path of M and only curves a pen, and one with a line or an arc a shape", () => {
      const { names, drawing } = setup(0);
      addShape(drawing, "M0 0c10 0 20 10 20 20", { strokeStyle: "#000" });
      addShape(drawing, "M0 0C10 0 20 10 20 20C30 30 40 40 50 50", { strokeStyle: "#000" });
      addShape(drawing, "M5 5l0.01 0", { strokeStyle: "#000" });
      addShape(drawing, "M0 0c10 0 20 10 20 20L5 5", { strokeStyle: "#000" });
      addShape(drawing, "M0 0A10 10 0 0 1 20 20", { strokeStyle: "#000" });
      expect(names()).toEqual(["Shape 2", "Shape 1", "Pen 3", "Pen 2", "Pen 1"]);
    });

    it("names a line edited into relative l a line, from two l on; one l of two points stays a pen", () => {
      const { names, drawing } = setup(0);
      addShape(drawing, "M0 0l20 20", { strokeStyle: "#000" });
      addShape(drawing, "M0 0l20 20l10 -5", { strokeStyle: "#000" });
      addShape(drawing, "M0 0l20 20l10 -5l-30 -15", { strokeStyle: "#000" });
      addShape(drawing, "M0 0l20 20l10 -5z", { strokeStyle: "#000" });
      expect(names()).toEqual(["Shape", "Line 2", "Line 1", "Pen"]);
    });

    it("numbers the shapes of a kind from the bottom only when there are several of it", () => {
      const { names, drawing, row } = drawn("pen", "line", "pen", "curve", "pen");
      expect(names()).toEqual(["Pen 3", "Shape", "Pen 2", "Line", "Pen 1"]);
      drawing.remove([idsOf(drawing)[0] as string]);
      expect(names()).toEqual(["Pen 2", "Shape", "Pen 1", "Line"]);
      drawing.remove([idsOf(drawing)[1] as string]);
      expect(names()).toEqual(["Pen", "Shape", "Line"]);
      expect(row("Pen")).toBeDefined();
    });

    it("numbers by place, so a shape that moves takes the number of its new place", () => {
      const { names, drawing } = drawn("line", "rect", "line");
      expect(names()).toEqual(["Line 2", "Rectangle", "Line 1"]);
      const [bottom, , top] = idsOf(drawing) as [string, string, string];
      drawing.update([{ id: bottom, z: { above: top } }]);
      expect(names()).toEqual(["Line 2", "Line 1", "Rectangle"]);
    });

    it("names the shapes of a saved drawing, in Japanese too", () => {
      const data = drawn("pen", "rect", "pen").drawing.toJSON();
      const { names } = setup(0, { data, lang: "ja" });
      expect(names()).toEqual(["ペン 2", "四角", "ペン 1"]);
    });
  });

  it("has no accessibility problems that axe-core finds, light or dark, enabled or disabled, empty or not", async () => {
    for (const name of ["light", "dark"] as const) {
      const { app, drawing, container } = setup(5, { theme: name });
      drawing.update([{ id: idsOf(drawing)[1] as string, hidden: true }]);
      drawing.update([{ id: idsOf(drawing)[2] as string, locked: true }]);
      drawing.select([idsOf(drawing)[3] as string]);
      theme(container, name);
      await frames();
      expect(await axeViolations(container)).toEqual([]);
      app.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
      app.disabled = false;
      drawing.remove(idsOf(drawing));
      expect(await axeViolations(container)).toEqual([]);
    }
  });
});

describe("the page app-layers", () => {
  it("lists the shapes of the page, and its buttons hide, lock and delete them", async () => {
    openPage(html);
    await import("./main.ts");
    openLayers(document);
    const rows = () => [...document.querySelectorAll<HTMLElement>(".p2d-layer-row")];
    expect(rows().map((r) => r.getAttribute("aria-label"))).toEqual(["Line", "Shape", "Pen"]);
    const inRow = (index: number, label: string) =>
      rows()[index]?.querySelector<HTMLButtonElement>(
        `button[aria-label="${label}"]`,
      ) as HTMLButtonElement;
    await userEvent.click(inRow(1, "Hide"));
    expect(rows()[1]?.hasAttribute("data-hidden")).toBe(true);
    await userEvent.click(inRow(0, "Lock"));
    expect(rows()[0]?.hasAttribute("data-locked")).toBe(true);
    await userEvent.click(inRow(2, "Delete"));
    expect(rows().map((r) => r.getAttribute("aria-label"))).toEqual(["Line", "Shape"]);
    expect($(".p2d-app").querySelector(".p2d-layers-title")?.textContent).toBe("Layers");
  });
});
// 時間を測るための一時的な行
