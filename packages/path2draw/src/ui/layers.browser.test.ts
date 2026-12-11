// colocation-ignore: the rows are sized, scrolled and dragged with the app's stylesheet
import "./style.css";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { bestOfRounds, ROWS_UPDATE_LIMITS } from "../../testing/speed.ts";
import { axeViolations, box, drag, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the list shows, orders, hides and removes the shapes of a real drawing
import { draw } from "../index.ts";
// colocation-ignore: the list follows the selection and the disabled state of a real editor
import { createEditor } from "./editor.ts";
import { mountLayers } from "./layers.ts";
// colocation-ignore: the editor needs the real tools to draw the shapes of the list
import { allTools } from "./tools.ts";

type Shortcuts = Parameters<typeof mountLayers>[1];

/**
 * Stands in for the shortcuts of the app (bindShortcuts): acts on the keys that reach the window
 * and that no part took (`defaultPrevented`), as Delete, Escape and the key of the line tool.
 */
function shortcuts(editor: Shortcuts): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const { drawing } = editor;
    const selected = drawing.selected;
    if ((event.key === "Delete" || event.key === "Backspace") && selected) drawing.remove(selected);
    else if (event.key === "Escape" && selected) drawing.select(null);
    else if (event.key === "l") editor.setTool("line");
    else return;
    event.preventDefault();
  };
  addEventListener("keydown", onKeyDown);
  return () => removeEventListener("keydown", onKeyDown);
}

const COLORS = ["#1f2328", "#e03131", "#f08c00", "#2f9e44", "#1c7ed6"];

const curve = (x: number) => (p: CanvasPath) => {
  p.moveTo(x, x);
  p.quadraticCurveTo(x + 30, x, x + 60, x + 40);
};

function setup(
  shapes = 5,
  options: Parameters<typeof mountLayers>[2] = {},
  labels?: "ja",
  height?: number,
) {
  const { canvas, drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools: allTools(), lang: labels });
  for (let i = 0; i < shapes; i++) {
    drawing.add(curve(40 + i * 8), {
      strokeStyle: COLORS[i % COLORS.length] as string,
      lineWidth: 5,
    });
  }
  const container = box();
  container.style.width = "320px";
  if (height) container.style.height = `${height}px`;
  container.style.display = "flex";
  container.style.flexDirection = "column";
  const layers = mountLayers(container, editor, options);
  later(() => {
    layers.destroy();
    editor.destroy();
  });
  const rows = () => [...layers.element.querySelectorAll<HTMLLIElement>(".p2d-layer-row")];
  const names = () => rows().map((r) => r.querySelector(".p2d-layer-name")?.textContent);
  const row = (name: string) => rows().find((r) => r.getAttribute("aria-label") === name)!;
  const button = (name: string, label: string) =>
    row(name).querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  const status = () => layers.element.querySelector("[aria-live]")?.textContent;
  return { canvas, drawing, editor, container, layers, rows, names, row, button, status };
}

function pointer(
  target: Element,
  type: string,
  clientY: number,
  pointerType: string,
  clientX = target.getBoundingClientRect().left + 4,
): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 7,
      isPrimary: true,
      pointerType,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX,
      clientY,
    }),
  );
}

const middle = (element: Element) => {
  const r = element.getBoundingClientRect();
  return r.top + r.height / 2;
};

function startDrag(rowElement: Element, pointerType: string): Element {
  const grip = rowElement.querySelector(".p2d-layer-grip")!;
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

describe("mountLayers", () => {
  it("shows one row for each shape, the top one first, named from the bottom", () => {
    const { container, layers, rows, names, drawing } = setup(3);
    expect(layers.element.parentElement).toBe(container);
    expect(layers.element.querySelector(".p2d-layers-title")?.textContent).toBe("Layers");
    // Safari drops the list role of a list with `list-style: none` unless it is written
    expect(layers.element.querySelector("ul")?.getAttribute("role")).toBe("list");
    expect(names()).toEqual(["Shape 3", "Shape 2", "Shape 1"]);
    expect(rows().map((r) => r.querySelectorAll("button").length)).toEqual([3, 3, 3]);

    drawing.add(curve(0), { strokeStyle: "#000" });
    expect(names()).toEqual(["Shape 4", "Shape 3", "Shape 2", "Shape 1"]);
  });

  it("draws a 32 by 32 picture of each shape for the pixel ratio of the screen", () => {
    const { rows } = setup(2);
    for (const r of rows()) {
      const thumb = r.querySelector<HTMLCanvasElement>("canvas.p2d-layer-thumb")!;
      expect(thumb.getBoundingClientRect().width).toBe(32);
      expect(thumb.getBoundingClientRect().height).toBe(32);
      expect(thumb.width).toBe(Math.round(32 * devicePixelRatio));
      const pixels = thumb.getContext("2d")!.getImageData(0, 0, thumb.width, thumb.height).data;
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
    drawing.add(line, { strokeStyle: "#000", lineWidth: 60 });
    drawing.add(line, {
      strokeStyle: "#000",
      lineWidth: 60,
      lineDash: [200, 200],
      lineDashOffset: 100,
    });
    drawing.add(line, { strokeStyle: "#000", lineWidth: 60 });
    const inked = rows().map((r) => {
      const thumb = r.querySelector<HTMLCanvasElement>("canvas.p2d-layer-thumb")!;
      const { data } = thumb.getContext("2d")!.getImageData(0, 0, thumb.width, thumb.height);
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

  it("leaves out the pictures with `thumbnails: false`", () => {
    const { layers } = setup(2, { thumbnails: false });
    expect(layers.element.querySelector("canvas")).toBeNull();
  });

  it('says "No shapes yet" while there is no shape', () => {
    const { layers, drawing, rows } = setup(0);
    const empty = layers.element.querySelector<HTMLElement>(".p2d-layers-empty")!;
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toBe("No shapes yet");
    drawing.add(curve(0), { strokeStyle: "#000" });
    expect(empty.hidden).toBe(true);
    expect(rows()).toHaveLength(1);
    drawing.undo();
    expect(empty.hidden).toBe(false);
    expect(rows()).toHaveLength(0);
  });

  it("selects the shape of a pressed row, and marks the row of the selected shape", async () => {
    const { drawing, row } = setup();
    await userEvent.click(row("Shape 2").querySelector(".p2d-layer-name")!);
    expect(drawing.selected).toBe(drawing.paths[1]);
    expect(row("Shape 2").getAttribute("aria-current")).toBe("true");

    drawing.select(drawing.paths[4] as Path2D);
    expect(row("Shape 2").hasAttribute("aria-current")).toBe(false);
    expect(row("Shape 5").getAttribute("aria-current")).toBe("true");
  });

  it("hides and shows a shape with its button, and Undo brings the flag back", async () => {
    const { drawing, row, button } = setup();
    const path = drawing.paths[2] as Path2D;
    const hide = button("Shape 3", "Hide");
    expect(hide.getAttribute("aria-pressed")).toBe("false");
    expect(hide.title).toBe("Hide");

    await userEvent.click(hide);
    expect(drawing.get(path)).toMatchObject({ hidden: true, locked: false });
    expect(hide.getAttribute("aria-pressed")).toBe("true");
    expect(hide.title).toBe("Show");
    expect(row("Shape 3").hasAttribute("data-hidden")).toBe(true);

    drawing.undo();
    expect(drawing.get(path)).toMatchObject({ hidden: false, locked: false });
    expect(hide.getAttribute("aria-pressed")).toBe("false");
    expect(row("Shape 3").hasAttribute("data-hidden")).toBe(false);
  });

  it("locks and unlocks a shape with its button, and Undo brings the flag back", async () => {
    const { drawing, row, button } = setup();
    const path = drawing.paths[0] as Path2D;
    const lock = button("Shape 1", "Lock");

    await userEvent.click(lock);
    expect(drawing.get(path)).toMatchObject({ hidden: false, locked: true });
    expect(lock.getAttribute("aria-pressed")).toBe("true");
    expect(lock.title).toBe("Unlock");
    expect(row("Shape 1").hasAttribute("data-locked")).toBe(true);

    await userEvent.click(lock);
    expect(drawing.get(path)).toMatchObject({ hidden: false, locked: false });
    drawing.undo();
    expect(drawing.get(path)).toMatchObject({ hidden: false, locked: true });
  });

  it("cannot select a hidden or a locked shape from its row", async () => {
    const { drawing, row } = setup();
    drawing.update(drawing.paths[1] as Path2D, { hidden: true });
    drawing.update(drawing.paths[2] as Path2D, { locked: true });
    await userEvent.click(row("Shape 2").querySelector(".p2d-layer-name")!);
    expect(drawing.selected).toBeNull();
    await userEvent.click(row("Shape 3").querySelector(".p2d-layer-name")!);
    expect(drawing.selected).toBeNull();
    expect(getComputedStyle(row("Shape 3")).cursor).toBe("default");
    expect(getComputedStyle(row("Shape 4")).cursor).toBe("pointer");
  });

  it("deletes a shape with its button, and Undo brings it back", async () => {
    const { drawing, names, button } = setup(3);
    const path = drawing.paths[1];
    await userEvent.click(button("Shape 2", "Delete"));
    expect(drawing.paths).not.toContain(path);
    expect(names()).toEqual(["Shape 2", "Shape 1"]);
    drawing.undo();
    expect(drawing.paths[1]).toBe(path);
    expect(names()).toEqual(["Shape 3", "Shape 2", "Shape 1"]);
  });

  it("lets Tab into the list once, at one row, and moves the focus with ↑, ↓, Home and End", async () => {
    const { rows, row } = setup();
    const before = document.createElement("button");
    before.textContent = "before";
    document.body.prepend(before);
    later(() => before.remove());

    expect(rows().filter((r) => r.tabIndex === 0)).toHaveLength(1);
    before.focus();
    await userEvent.tab();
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
    const tabbable = [...row("Shape 3").querySelectorAll("button")].every((b) => b.tabIndex === 0);
    expect(tabbable).toBe(true);
    const others = [...row("Shape 4").querySelectorAll("button")].every((b) => b.tabIndex === -1);
    expect(others).toBe(true);
  });

  it("moves a shape with Alt+↑ and Alt+↓, keeps the focus on its row and reads where it went", async () => {
    const { drawing, row, status } = setup();
    const path = drawing.paths[2] as Path2D;
    row("Shape 3").focus();

    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(drawing.paths.indexOf(path)).toBe(3);
    expect(focused()).toBe("Shape 4");
    expect(status()).toBe("Shape 3 moved to position 2 of 5");

    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(drawing.paths.indexOf(path)).toBe(1);
    expect(focused()).toBe("Shape 2");
    expect(status()).toBe("Shape 3 moved to position 4 of 5");

    drawing.undo();
    expect(drawing.paths.indexOf(path)).toBe(2);
  });

  it("does nothing with Alt+↑ on the top row", async () => {
    const { drawing, row } = setup(3);
    const before = [...drawing.paths];
    row("Shape 3").focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(drawing.paths).toEqual(before);
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(drawing.paths).toHaveLength(2);
  });

  it("selects with Enter and Space, hides with H, locks with L and deletes with Delete", async () => {
    const { drawing, row } = setup();
    const third = drawing.paths[2] as Path2D;
    row("Shape 3").focus();
    await userEvent.keyboard("{Enter}");
    expect(drawing.selected).toBe(third);
    drawing.select(null);
    await userEvent.keyboard(" ");
    expect(drawing.selected).toBe(third);

    await userEvent.keyboard("h");
    expect(drawing.get(third)?.hidden).toBe(true);
    await userEvent.keyboard("h");
    expect(drawing.get(third)?.hidden).toBe(false);
    await userEvent.keyboard("l");
    expect(drawing.get(third)?.locked).toBe(true);
    expect(focused()).toBe("Shape 3");

    await userEvent.keyboard("{Delete}");
    expect(drawing.paths).not.toContain(third);
    expect(focused()).toBe("Shape 2");
    await userEvent.keyboard("{Backspace}");
    expect(drawing.paths).toHaveLength(3);
    expect(focused()).toBe("Shape 1");
  });

  it("takes its keys away from bindShortcuts, so Delete on a row removes only that shape", async () => {
    const { drawing, editor, row } = setup();
    const unbind = shortcuts(editor);
    later(unbind);
    const selected = drawing.paths[4] as Path2D;
    drawing.select(selected);
    row("Shape 2").focus();
    await userEvent.keyboard("{Delete}");
    expect(drawing.paths).toHaveLength(4);
    expect(drawing.paths).toContain(selected);
    await userEvent.keyboard("l");
    expect(editor.tool).toBe("pen");
  });

  for (const pointerType of ["mouse", "touch"]) {
    it(`reorders by dragging the handle (${pointerType}), as one step of the history`, () => {
      const { drawing, row, status, layers } = setup();
      const before = [...drawing.paths];
      const top = row("Shape 5");
      const grip = startDrag(top, pointerType);
      const y = middle(row("Shape 2")) + 4;
      pointer(grip, "pointermove", y, pointerType);
      const drop = layers.element.querySelector<HTMLElement>(".p2d-layer-drop")!;
      expect(drop.hidden).toBe(false);
      expect(top.hasAttribute("data-dragging")).toBe(true);
      pointer(grip, "pointerup", y, pointerType);

      expect(drop.hidden).toBe(true);
      expect(top.hasAttribute("data-dragging")).toBe(false);
      expect(drawing.paths).toEqual([before[0], before[4], before[1], before[2], before[3]]);
      expect(status()).toBe("Shape 5 moved to position 4 of 5");
      drawing.undo();
      expect(drawing.paths).toEqual(before);
    });
  }

  it("does not select the shape when its handle is pressed or dragged", async () => {
    const { drawing, row } = setup();
    dragRow(row("Shape 1"), middle(row("Shape 1")), "mouse");
    await userEvent.click(row("Shape 1").querySelector(".p2d-layer-grip")!);
    expect(drawing.selected).toBeNull();
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(drawing.paths).toHaveLength(4);
  });

  it("cancels a drag with Escape, and keeps the order", () => {
    const { drawing, row, editor, layers } = setup();
    const unbind = shortcuts(editor);
    later(unbind);
    drawing.select(drawing.paths[0] as Path2D);
    const before = [...drawing.paths];
    const grip = startDrag(row("Shape 5"), "touch");
    const y = middle(row("Shape 1"));
    pointer(grip, "pointermove", y, "touch");
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    expect(layers.element.querySelector<HTMLElement>(".p2d-layer-drop")!.hidden).toBe(true);
    pointer(grip, "pointerup", y, "touch");
    expect(drawing.paths).toEqual(before);
    expect(drawing.selected).toBe(drawing.paths[0]);
  });

  it("scrolls the list while a row is dragged to its edge", async () => {
    const { layers, row } = setup(20, {}, undefined, 200);
    const list = layers.element.querySelector<HTMLElement>(".p2d-layer-list")!;
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    const grip = startDrag(row("Shape 20"), "touch");
    pointer(grip, "pointermove", list.getBoundingClientRect().bottom - 4, "touch");
    await vi.waitFor(() => expect(list.scrollTop).toBeGreaterThan(40));
    pointer(grip, "pointercancel", list.getBoundingClientRect().bottom - 4, "touch");
  });

  it("keeps the handle for dragging and lets the rest of the list scroll with a finger", () => {
    const { row } = setup(2);
    const first = row("Shape 2");
    expect(getComputedStyle(first.querySelector(".p2d-layer-grip")!).touchAction).toBe("none");
    expect(getComputedStyle(first).touchAction).toBe("auto");
  });

  it("updates the rows of 100 shapes in less than 16 ms after one change, without repainting the other pictures", () => {
    const { drawing } = setupDrawing(draw);
    const ed = createEditor(drawing, { tools: allTools() });
    for (let i = 0; i < 100; i++) {
      drawing.add(`M${i * 7} ${i * 5} L${i * 7 + 60} ${i * 5 + 40}`, {
        strokeStyle: COLORS[i % 5] as string,
        lineWidth: 3,
      });
    }
    let start = 0;
    const times: number[] = [];
    drawing.addEventListener("change", () => {
      start = performance.now();
    });
    const container = box();
    container.style.height = "300px";
    container.style.display = "flex";
    const layers = mountLayers(container, ed);
    later(() => {
      layers.destroy();
      ed.destroy();
    });
    drawing.addEventListener("change", () => times.push(performance.now() - start));

    const rows = [...layers.element.querySelectorAll(".p2d-layer-row")];
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
    later(() => getContext.mockRestore());
    const tenChanges = (): number[] => {
      times.length = 0;
      for (let i = 0; i < 10; i++) {
        drawing.update(drawing.paths[50] as Path2D, {
          style: {
            strokeStyle: COLORS[i % 2 ? 1 : 4] as string,
          },
        });
      }
      return times;
    };
    tenChanges();
    const thumbs = getContext.mock.contexts.filter((c) =>
      (c as HTMLCanvasElement).classList.contains("p2d-layer-thumb"),
    );
    expect(thumbs).toHaveLength(10);
    expect(new Set(thumbs).size).toBe(1);
    expect([...layers.element.querySelectorAll(".p2d-layer-row")]).toEqual(rows);
    const { median, report } = bestOfRounds("dom", 3, ROWS_UPDATE_LIMITS, tenChanges);
    console.log(`layers update: ${report}`);
    expect(median).toBeLessThan(ROWS_UPDATE_LIMITS.median);
  });

  it("is disabled while the editor is", async () => {
    const { drawing, editor, layers, row } = setup();
    editor.disabled = true;
    const buttons = [...layers.element.querySelectorAll("button")];
    expect(buttons.every((b) => b.matches(":disabled"))).toBe(true);
    await userEvent.click(row("Shape 2").querySelector(".p2d-layer-name")!);
    expect(drawing.selected).toBeNull();
    row("Shape 2").focus();
    await userEvent.keyboard("h{Delete}{Alt>}{ArrowUp}{/Alt}");
    expect(drawing.paths).toHaveLength(5);
    expect(drawing.get(drawing.paths[1] as Path2D)).toMatchObject({ hidden: false, locked: false });
    expect(drawing.canUndo).toBe(true);
    const before = [...drawing.paths];
    dragRow(row("Shape 5"), middle(row("Shape 1")), "mouse");
    expect(drawing.paths).toEqual(before);

    editor.disabled = false;
    expect(buttons.every((b) => !b.matches(":disabled"))).toBe(true);
  });

  it("uses the words of the editor", () => {
    const { layers, names, button, drawing, row } = setup(2, {}, "ja");
    expect(layers.element.querySelector(".p2d-layers-title")?.textContent).toBe("レイヤー");
    expect(names()).toEqual(["図形 2", "図形 1"]);
    expect(button("図形 2", "隠す")).not.toBeNull();
    expect(button("図形 2", "ロック")).not.toBeNull();
    expect(button("図形 2", "削除")).not.toBeNull();
    drawing.update(drawing.paths[1] as Path2D, { hidden: true, locked: true });
    expect(button("図形 2", "隠す").title).toBe("表示する");
    expect(button("図形 2", "ロック").title).toBe("ロックを外す");
    expect(row("図形 1")).toBeDefined();
  });

  it("shows the inspector of the selected shape under the list, titled with the name of its row", () => {
    const { drawing, layers, row } = setup(2);
    const inspector = layers.element.querySelector<HTMLFieldSetElement>(".p2d-inspector")!;
    expect(inspector.hidden).toBe(true);
    drawing.select(drawing.paths[1] as Path2D);
    expect(inspector.hidden).toBe(false);
    expect(inspector.querySelector("legend")?.textContent).toBe(
      row("Shape 2").querySelector(".p2d-layer-name")?.textContent,
    );
    drawing.select(null);
    expect(inspector.hidden).toBe(true);
  });

  it("leaves the inspector out with inspector: false", () => {
    const { drawing, layers } = setup(2, { inspector: false });
    drawing.select(drawing.paths[0] as Path2D);
    expect(layers.element.querySelector(".p2d-inspector")).toBeNull();
  });

  it("stops following the drawing on destroy", () => {
    const { drawing, layers, rows } = setup(2);
    layers.destroy();
    expect(layers.element.isConnected).toBe(false);
    drawing.add("M0 0 L10 10", { strokeStyle: "#000" });
    expect(rows()).toHaveLength(2);
  });

  describe("the names", () => {
    const drawn = (...kinds: ("pen" | "line" | "rect" | "curve")[]) => {
      const parts = setup(0);
      const { drawing, editor } = parts;
      kinds.forEach((kind, i) => {
        const x = 40 + i * 30;
        const a: [number, number] = [x, 100];
        const b: [number, number] = [x + 60, 140];
        const c: [number, number] = [x + 120, 180];
        if (kind === "curve") drawing.add(curve(x), { strokeStyle: "#000" });
        else {
          editor.setTool(kind);
          drag(parts.canvas, kind === "pen" ? [a, b, c] : [a, c]);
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
      drawing.add("M0 0c10 0 20 10 20 20", { strokeStyle: "#000" });
      drawing.add("M0 0C10 0 20 10 20 20C30 30 40 40 50 50", { strokeStyle: "#000" });
      drawing.add("M5 5l0.01 0", { strokeStyle: "#000" });
      drawing.add("M0 0c10 0 20 10 20 20L5 5", { strokeStyle: "#000" });
      drawing.add("M0 0A10 10 0 0 1 20 20", { strokeStyle: "#000" });
      expect(names()).toEqual(["Shape 2", "Shape 1", "Pen 3", "Pen 2", "Pen 1"]);
    });

    it("names a line edited into relative l a line, from two l on; one l of two points stays a pen", () => {
      const { names, drawing } = setup(0);
      drawing.add("M0 0l20 20", { strokeStyle: "#000" });
      drawing.add("M0 0l20 20l10 -5", { strokeStyle: "#000" });
      drawing.add("M0 0l20 20l10 -5l-30 -15", { strokeStyle: "#000" });
      drawing.add("M0 0l20 20l10 -5z", { strokeStyle: "#000" });
      expect(names()).toEqual(["Shape", "Line 2", "Line 1", "Pen"]);
    });

    it("numbers the shapes of a kind from the bottom only when there are several of it", () => {
      const { names, drawing, row } = drawn("pen", "line", "pen", "curve", "pen");
      expect(names()).toEqual(["Pen 3", "Shape", "Pen 2", "Line", "Pen 1"]);
      drawing.remove(drawing.paths[0] as Path2D);
      expect(names()).toEqual(["Pen 2", "Shape", "Pen 1", "Line"]);
      drawing.remove(drawing.paths[1] as Path2D);
      expect(names()).toEqual(["Pen", "Shape", "Line"]);
      expect(row("Pen")).toBeDefined();
    });

    it("numbers by place, so a shape that moves takes the number of its new place", () => {
      const { names, drawing } = drawn("line", "rect", "line");
      expect(names()).toEqual(["Line 2", "Rectangle", "Line 1"]);
      drawing.reorder(drawing.paths[0] as Path2D, 2);
      expect(names()).toEqual(["Line 2", "Line 1", "Rectangle"]);
    });

    it("names the shapes of a saved drawing, in Japanese too", () => {
      const data = drawn("pen", "rect", "pen").drawing.toJSON();
      const canvas = document.createElement("canvas");
      canvas.style.cssText = "position:fixed;left:0;top:0;width:200px;height:150px";
      document.body.append(canvas);
      const view = draw(canvas, { data });
      const editor = createEditor(view, { tools: allTools(), lang: "ja" });
      const layers = mountLayers(box(), editor);
      later(() => {
        layers.destroy();
        editor.destroy();
        view.destroy();
        canvas.remove();
      });
      const names = [...layers.element.querySelectorAll(".p2d-layer-name")].map(
        (n) => n.textContent,
      );
      expect(names).toEqual(["ペン 2", "四角", "ペン 1"]);
    });
  });

  it("has no accessibility problems that axe-core finds, light or dark, enabled or disabled, empty or not", async () => {
    for (const theme of ["light", "dark"]) {
      const { drawing, editor, container } = setup();
      drawing.update(drawing.paths[1] as Path2D, { hidden: true });
      drawing.update(drawing.paths[2] as Path2D, { locked: true });
      drawing.select(drawing.paths[3] as Path2D);
      container.dataset.p2dTheme = theme;
      container.style.background = theme === "dark" ? "#15171a" : "#ffffff";
      expect(await axeViolations(container)).toEqual([]);
      editor.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
      editor.disabled = false;
      drawing.clear();
      expect(await axeViolations(container)).toEqual([]);
    }
  });
});
