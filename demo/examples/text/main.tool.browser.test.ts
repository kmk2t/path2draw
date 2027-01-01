import { type Drawing, draw, editTool, penTool, type ShapeData, textTool } from "path2draw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { drag, later, setupDrawing } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

const SIZE = 20;
const LINE = SIZE * 1.2;

const setup = (options: Parameters<typeof textTool>[0] = {}) =>
  setupDrawing((canvas, size) =>
    draw(canvas, { ...size, color: "#1d4ed8", tool: textTool({ size: SIZE, ...options }) }),
  );

const field = () => document.querySelector("textarea");
const texts = (drawing: Drawing): ShapeData[] => drawing.shapes.filter((shape) => shape.text);
const press = (canvas: HTMLCanvasElement, x: number, y: number, pointerType = "mouse") =>
  drag(canvas, [[x, y]], pointerType);
const boxOf = (d: string) => {
  const [, width, height] = /^M0 0H([\d.]+)V([\d.]+)H0Z$/.exec(d) ?? [];
  return { width: Number(width), height: Number(height) };
};

describe("textTool in a browser", () => {
  it("a press opens a text field there, and what is typed becomes a text in drawing.color, as one undo step", async () => {
    const { canvas, drawing } = setup();
    const heard: boolean[] = [];
    drawing.onChange((change) => {
      if (Object.keys(change.shapes).length > 0) heard.push(drawing.canUndo);
    });
    press(canvas, 200, 300);
    const open = field();
    expect(open).not.toBeNull();
    expect(document.activeElement).toBe(open);
    expect(open?.getAttribute("aria-label")).toBe("Text");
    expect(open?.previousElementSibling).toBe(canvas);
    const rect = open?.getBoundingClientRect() as DOMRect;
    const canvasRect = canvas.getBoundingClientRect();
    const cssPerUnit = canvasRect.width / 800;
    expect(rect.left).toBeCloseTo(canvasRect.left + 200 * cssPerUnit, 0);
    expect(rect.top).toBeCloseTo(canvasRect.top + (300 - LINE / 2) * cssPerUnit, 0);
    expect(drawing.shapes).toHaveLength(0);

    await userEvent.keyboard("Hello");
    await userEvent.keyboard("{Escape}");
    expect(field()).toBeNull();
    const [text, ...others] = texts(drawing);
    expect(others).toHaveLength(0);
    expect(text).toMatchObject({
      text: { value: "Hello", size: SIZE, family: "sans-serif" },
      style: { fillStyle: "#1d4ed8" },
      transform: [1, 0, 0, 1, 200, 300 - LINE / 2],
    });
    const box = boxOf(text?.d ?? "");
    expect(box.width).toBeGreaterThan(SIZE);
    expect(box.height).toBe(LINE);
    expect(heard).toEqual([true]);
    drawing.undo();
    expect(drawing.shapes).toHaveLength(0);
    drawing.redo();
    expect(texts(drawing)[0]?.text?.value).toBe("Hello");
  });

  it("Enter starts a new line: the text has both lines and its box is two lines high", async () => {
    const { canvas, drawing } = setup({ family: "monospace" });
    press(canvas, 100, 100);
    await userEvent.keyboard("one{Enter}two");
    expect(field()).not.toBeNull();
    const height = field()?.getBoundingClientRect().height ?? 0;
    expect(height).toBeGreaterThan(LINE * 1.5 * (canvas.getBoundingClientRect().width / 800));
    await userEvent.keyboard("{Escape}");
    const [text] = texts(drawing);
    expect(text?.text).toEqual({ value: "one\ntwo", size: SIZE, family: "monospace" });
    expect(boxOf(text?.d ?? "").height).toBe(LINE * 2);
  });

  it("keys of an input method that is composing do not end the field: Enter and Escape go to the input method", async () => {
    const { canvas, drawing } = setup();
    press(canvas, 100, 100);
    const open = field() as HTMLTextAreaElement;
    const keydown = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
      open.dispatchEvent(event);
      return event;
    };
    open.dispatchEvent(new CompositionEvent("compositionstart", { data: "" }));
    expect(keydown({ key: "Escape" }).defaultPrevented).toBe(false);
    expect(keydown({ key: "Enter", isComposing: true }).defaultPrevented).toBe(false);
    expect(field()).toBe(open);
    open.value = "日本語";
    open.dispatchEvent(new CompositionEvent("compositionend", { data: "日本語" }));
    expect(keydown({ key: "Escape", keyCode: 229 }).defaultPrevented).toBe(false);
    expect(keydown({ key: "Escape", isComposing: true }).defaultPrevented).toBe(false);
    expect(field()).toBe(open);
    expect(drawing.shapes).toHaveLength(0);

    expect(keydown({ key: "Escape" }).defaultPrevented).toBe(true);
    expect(field()).toBeNull();
    expect(texts(drawing)[0]?.text?.value).toBe("日本語");
  });

  it("an empty text, or one of only spaces and line breaks, is not added", async () => {
    const { canvas, drawing } = setup();
    press(canvas, 100, 100);
    await userEvent.keyboard("{Escape}");
    press(canvas, 100, 200);
    await userEvent.keyboard("  {Enter} ");
    await userEvent.keyboard("{Escape}");
    expect(field()).toBeNull();
    expect(drawing.shapes).toHaveLength(0);
    expect(drawing.canUndo).toBe(false);
  });

  it("a press on the canvas while the field is open only ends it; the next press starts a new text", async () => {
    const { canvas, drawing } = setup();
    press(canvas, 100, 100);
    await userEvent.keyboard("first");
    press(canvas, 400, 400);
    expect(field()).toBeNull();
    expect(texts(drawing).map((shape) => shape.text?.value)).toEqual(["first"]);
    press(canvas, 400, 400);
    await userEvent.keyboard("second");
    (document.activeElement as HTMLElement).blur();
    expect(field()).toBeNull();
    expect(texts(drawing).map((shape) => shape.text?.value)).toEqual(["first", "second"]);
  });

  it("finishTool, another tool and destroy end the field and keep what was typed", async () => {
    const { canvas, drawing } = setup();
    press(canvas, 100, 100);
    await userEvent.keyboard("a");
    expect(drawing.finishTool()).toBe(true);
    expect(drawing.finishTool()).toBe(false);
    press(canvas, 100, 200);
    await userEvent.keyboard("b");
    drawing.tool = penTool();
    expect(field()).toBeNull();
    drawing.tool = textTool();
    press(canvas, 100, 300);
    await userEvent.keyboard("c");
    drawing.destroy();
    expect(field()).toBeNull();
    expect(texts(drawing).map((shape) => shape.text?.value)).toEqual(["a", "b", "c"]);
  });

  it("the focus goes back to where it was when the field ends with Escape", async () => {
    const { canvas } = setup();
    const before = document.createElement("button");
    document.body.append(before);
    later(() => before.remove());
    before.focus();
    press(canvas, 100, 100);
    expect(document.activeElement).toBe(field());
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(before);
  });

  it("the field follows the zoom: its font is the size of the text on the canvas", async () => {
    const { canvas, drawing } = setup();
    drawing.changeCanvas({ zoom: 2 });
    press(canvas, 100, 100);
    const cssPerUnit = (canvas.getBoundingClientRect().width / 800) * 2;
    expect(Number.parseFloat(getComputedStyle(field() as Element).fontSize)).toBeCloseTo(
      SIZE * cssPerUnit,
      1,
    );
    await userEvent.keyboard("Zoomed{Escape}");
    expect(texts(drawing)[0]?.text?.size).toBe(SIZE);
  });

  it("a text smaller than 16px on the screen keeps a 16px font in the field, so that Safari does not zoom in, and the field still covers the text", async () => {
    const { canvas, drawing } = setup({ size: 12 });
    press(canvas, 100, 100);
    const open = field() as HTMLTextAreaElement;
    const cssPerUnit = canvas.getBoundingClientRect().width / 800;
    expect(12 * cssPerUnit).toBeLessThan(16);
    expect(getComputedStyle(open).fontSize).toBe("16px");
    await userEvent.keyboard("small");
    const rect = open.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    expect(rect.left).toBeCloseTo(canvasRect.left + 100 * cssPerUnit, 0);
    expect(rect.top).toBeCloseTo(canvasRect.top + (100 - 12 * 0.6) * cssPerUnit, 0);
    expect(rect.height).toBeCloseTo(12 * 1.2 * cssPerUnit, 0);
    await userEvent.keyboard("{Escape}");
    const width = boxOf(texts(drawing)[0]?.d ?? "").width;
    expect(rect.width).toBeCloseTo((width + 12) * cssPerUnit, 0);
  });

  it("works on an infinite canvas: the text is where the canvas was pressed", async () => {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:20px;top:30px;width:400px;height:300px";
    document.body.append(canvas);
    canvas.setPointerCapture = () => {};
    const drawing = draw(canvas, { tool: textTool({ size: SIZE }) });
    later(() => {
      drawing.destroy();
      canvas.remove();
    });
    drawing.changeCanvas({ scrollBy: { x: -500, y: -1000 } });
    const at = (type: string) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          clientX: 120,
          clientY: 80,
        }),
      );
    at("pointerdown");
    at("pointerup");
    await userEvent.keyboard("Far{Escape}");
    const [text] = texts(drawing);
    const point = drawing.pointOf({ clientX: 120, clientY: 80 } as PointerEvent);
    expect(text?.transform?.[4]).toBeCloseTo(point.x, 6);
    expect(text?.transform?.[5]).toBeCloseTo(point.y - LINE / 2, 6);
    expect(text?.transform?.[5]).toBeLessThan(-900);
  });
});

describe("textTool with sizeByDrag in a browser", () => {
  const isPainted = (canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    return data.some((byte, i) => i % 4 === 3 && byte > 0);
  };
  const type = async (words: string) => {
    await userEvent.keyboard(words);
    await userEvent.keyboard("{Escape}");
  };

  for (const pointerType of ["mouse", "touch"]) {
    for (const zoom of [1, 2]) {
      it(`one line is as high as the drag, in any direction, with a ${pointerType} at zoom ${zoom}`, async () => {
        const { canvas, drawing } = setup({ sizeByDrag: true });
        drawing.changeCanvas({ zoom });
        const corners = [
          [100, 100],
          [220, 160],
        ] as const;
        const [[x0, y0], [x1, y1]] = corners;
        for (const [from, to] of [
          [
            [x0, y0],
            [x1, y1],
          ],
          [
            [x1, y1],
            [x0, y0],
          ],
          [
            [x1, y0],
            [x0, y1],
          ],
          [
            [x0, y1],
            [x1, y0],
          ],
        ] as [[number, number], [number, number]][]) {
          drag(canvas, [from, to], pointerType);
          const seen = field()!.getBoundingClientRect();
          const cssPerUnit = canvas.getBoundingClientRect().width / 800;
          expect(seen.height).toBeCloseTo(60 * cssPerUnit, 0);
          await type("Tall");
          const [text] = texts(drawing);
          const units = 1 / zoom;
          expect(text?.text?.size).toBeCloseTo((60 / 1.2) * units, 1);
          expect(boxOf(text?.d ?? "").height).toBeCloseTo(60 * units, 1);
          const { x, y } = drawing.pointOf({
            clientX: canvas.getBoundingClientRect().left + x0 * cssPerUnit,
            clientY: canvas.getBoundingClientRect().top + y0 * cssPerUnit,
          });
          expect(text?.transform?.[4]).toBeCloseTo(x, 1);
          expect(text?.transform?.[5]).toBeCloseTo(y, 1);
          drawing.undo();
          expect(drawing.shapes).toHaveLength(0);
          expect(drawing.canUndo).toBe(false);
        }
      });
    }
  }

  it("shows the size while the pointer moves and adds nothing before the release; without a word nothing is added", async () => {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;left:0;top:0;width:400px;height:300px";
    document.body.append(canvas);
    canvas.setPointerCapture = () => {};
    const drawing = draw(canvas, { width: 400, height: 300, tool: textTool({ sizeByDrag: true }) });
    later(() => {
      drawing.destroy();
      canvas.remove();
    });
    const at = (name: string, clientX: number, clientY: number) =>
      canvas.dispatchEvent(
        new PointerEvent(name, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "touch",
          clientX,
          clientY,
        }),
      );
    const painted = (is: boolean) => eventually(() => expect(isPainted(canvas)).toBe(is));
    await painted(false);
    at("pointerdown", 50, 50);
    at("pointermove", 200, 150);
    await painted(true);
    expect(field()).toBeNull();
    expect(drawing.shapes).toHaveLength(0);
    at("pointercancel", 200, 150);
    await painted(false);
    expect(field()).toBeNull();

    at("pointerdown", 50, 50);
    at("pointermove", 200, 150);
    at("pointerup", 200, 150);
    expect(field()).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(drawing.shapes).toHaveLength(0);
    expect(drawing.canUndo).toBe(false);
    await painted(false);
  });

  it("a press, a trembling finger and a flat drag take the size of the tool; so does every drag without sizeByDrag", async () => {
    const { canvas, drawing } = setup({ sizeByDrag: true });
    const sizeOf = async (points: [number, number][]) => {
      drag(canvas, points, "touch");
      await type("a");
      const size = texts(drawing).at(-1)?.text?.size;
      drawing.undo();
      return size;
    };
    expect(await sizeOf([[100, 100]])).toBe(SIZE);
    expect(
      await sizeOf([
        [100, 100],
        [102, 102],
      ]),
    ).toBe(SIZE);
    expect(
      await sizeOf([
        [100, 100],
        [300, 101],
      ]),
    ).toBe(SIZE);
    drawing.tool = textTool({ size: SIZE });
    expect(
      await sizeOf([
        [100, 100],
        [300, 200],
      ]),
    ).toBe(SIZE);
  });
});

describe("editTool on a text in a browser", () => {
  const withText = async () => {
    const made = setup();
    press(made.canvas, 200, 200);
    await userEvent.keyboard("Hi{Escape}");
    made.drawing.tool = editTool();
    const [text] = texts(made.drawing);
    return { ...made, text: text as ShapeData };
  };
  const doubleClick = (canvas: HTMLCanvasElement, x: number, y: number) => {
    press(canvas, x, y);
    press(canvas, x, y);
  };

  it("a double click opens the field with the words, the canvas leaves the text out, and the new words are one undo step", async () => {
    const { canvas, drawing, text } = await withText();
    const before = boxOf(text.d).width;
    doubleClick(canvas, 205, 200);
    const open = field() as HTMLTextAreaElement;
    expect(open.value).toBe("Hi");
    expect(document.activeElement).toBe(open);
    expect(open.selectionStart).toBe(2);
    await userEvent.keyboard(" there{Enter}friend");
    await userEvent.keyboard("{Escape}");
    const [edited, ...others] = texts(drawing);
    expect(others).toHaveLength(0);
    expect(edited?.id).toBe(text.id);
    expect(edited?.text?.value).toBe("Hi there\nfriend");
    expect(edited?.transform).toEqual(text.transform);
    const box = boxOf(edited?.d ?? "");
    expect(box.width).toBeGreaterThan(before);
    expect(box.height).toBe(LINE * 2);
    drawing.undo();
    expect(texts(drawing)[0]).toEqual(text);
    drawing.redo();
    expect(texts(drawing)[0]?.text?.value).toBe("Hi there\nfriend");
  });

  it("a double tap a little apart opens the field too", async () => {
    const { canvas, text } = await withText();
    press(canvas, 205, 200, "touch");
    press(canvas, 215, 205, "touch");
    expect(field()?.value).toBe(text.text?.value);
    await userEvent.keyboard("{Escape}");
  });

  it("what someone else changed while the field was open stays, and the words are written; a text they removed stays removed", async () => {
    const { canvas, drawing, text } = await withText();
    doubleClick(canvas, 205, 200);
    drawing.update([
      { id: text.id, transform: [1, 0, 0, 1, 300, 400], style: { fillStyle: "#f00" } },
    ]);
    await userEvent.keyboard("!{Escape}");
    expect(texts(drawing)[0]).toMatchObject({
      id: text.id,
      text: { value: "Hi!" },
      transform: [1, 0, 0, 1, 300, 400],
      style: { fillStyle: "#f00" },
    });

    doubleClick(canvas, 305, 412);
    expect(field()).not.toBeNull();
    drawing.remove([text.id]);
    await userEvent.keyboard("?{Escape}");
    expect(texts(drawing)).toHaveLength(0);
  });

  it("a text edited until it is empty is removed, and undo brings it back", async () => {
    const { canvas, drawing, text } = await withText();
    doubleClick(canvas, 205, 200);
    await userEvent.keyboard("{Backspace}{Backspace}{Escape}");
    expect(drawing.shapes).toHaveLength(0);
    drawing.undo();
    expect(texts(drawing)[0]).toEqual(text);
  });

  it("a text has no handles: a drag moves it and keeps its box, and a single press does not open the field", async () => {
    const { canvas, drawing, text } = await withText();
    drag(canvas, [
      [205, 200],
      [255, 260],
    ]);
    expect(field()).toBeNull();
    const [moved] = texts(drawing);
    expect(moved?.d).toBe(text.d);
    expect(moved?.transform?.[4]).toBeCloseTo((text.transform?.[4] ?? 0) + 50, 6);
    const [x0, y0] = [text.transform?.[4] ?? 0, text.transform?.[5] ?? 0];
    drag(canvas, [
      [x0 + 50, y0 + 60],
      [x0 + 150, y0 + 160],
    ]);
    expect(texts(drawing)[0]?.d).toBe(text.d);
  });

  it("an unchanged text writes nothing", async () => {
    const { canvas, drawing } = await withText();
    doubleClick(canvas, 205, 200);
    await userEvent.keyboard("{Escape}");
    drawing.undo();
    expect(drawing.shapes).toHaveLength(0);
  });
});
// 時間を測るための一時的な行
