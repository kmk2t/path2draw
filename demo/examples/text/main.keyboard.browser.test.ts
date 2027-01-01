import { type Drawing, draw, editTool, textTool, zoomGestures } from "path2draw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { endOfText, fakePhoneKeyboard } from "../../testing/keyboard.ts";
import { drag, setupDrawing } from "../../testing/ui.ts";

const SIZE = 20;
const KEYBOARD_TOP = 200;

const setup = () =>
  setupDrawing((canvas, size) =>
    draw(canvas, { ...size, zoom: zoomGestures(), tool: textTool({ size: SIZE }) }),
  );
const field = () => document.querySelector("textarea") as HTMLTextAreaElement;
const placeOf = (canvas: HTMLCanvasElement, drawing: Drawing) => {
  const { left, top, right, bottom } = canvas.getBoundingClientRect();
  const { translate, clipPath } = canvas.style;
  return { left, top, right, bottom, translate, clipPath, zoom: drawing.view.zoom };
};
const press = (canvas: HTMLCanvasElement, x: number, y: number) => drag(canvas, [[x, y]]);

describe("the caret of the text field and the keyboard of a phone", () => {
  it("a text low on the canvas comes above the keyboard when it opens, and the canvas goes back after Escape", async () => {
    const { canvas, drawing } = setup();
    const keyboard = fakePhoneKeyboard();
    const before = placeOf(canvas, drawing);
    press(canvas, 200, 560);
    expect(placeOf(canvas, drawing)).toEqual(before);
    keyboard.open(KEYBOARD_TOP);
    expect(endOfText(field()).bottom).toBeLessThanOrEqual(KEYBOARD_TOP);
    expect(endOfText(field()).top).toBeGreaterThanOrEqual(before.top);
    await userEvent.keyboard("Hi");
    expect(endOfText(field()).bottom).toBeLessThanOrEqual(KEYBOARD_TOP);
    await userEvent.keyboard("{Escape}");
    expect(placeOf(canvas, drawing)).toEqual(before);
    expect(drawing.shapes[0]?.transform).toEqual([1, 0, 0, 1, 200, 560 - (SIZE * 1.2) / 2]);
  });

  it("a text above the keyboard moves nothing", async () => {
    const { canvas, drawing } = setup();
    const keyboard = fakePhoneKeyboard();
    const before = placeOf(canvas, drawing);
    press(canvas, 200, 100);
    keyboard.open(KEYBOARD_TOP);
    await userEvent.keyboard("Hi");
    expect(placeOf(canvas, drawing)).toEqual(before);
  });

  it("each new line stays above the keyboard, and the canvas goes back when the keyboard closes", async () => {
    const { canvas, drawing } = setup();
    const keyboard = fakePhoneKeyboard();
    const before = placeOf(canvas, drawing);
    press(canvas, 200, 300);
    keyboard.open(KEYBOARD_TOP);
    for (let line = 0; line < 6; line++) {
      await userEvent.keyboard("a{Enter}");
      expect(endOfText(field()).bottom).toBeLessThanOrEqual(KEYBOARD_TOP);
    }
    expect(placeOf(canvas, drawing).top).toBeLessThan(before.top);
    keyboard.close();
    expect(placeOf(canvas, drawing)).toEqual(before);
  });

  it("a long line stays in the canvas, and so does its start after Home", async () => {
    const { canvas, drawing } = setup();
    const before = placeOf(canvas, drawing);
    press(canvas, 600, 300);
    await userEvent.keyboard("a line that is too long for the canvas");
    const caret = endOfText(field());
    expect(field().getBoundingClientRect().width).toBeGreaterThan(before.right - 320);
    expect(caret.x).toBeLessThanOrEqual(before.right);
    expect(caret.x).toBeGreaterThan(before.left);
    field().setSelectionRange(0, 0);
    document.dispatchEvent(new Event("selectionchange"));
    expect(placeOf(canvas, drawing)).toEqual(before);
  });

  it("zoomed in, the caret comes above the keyboard and the view of the drawing stays", async () => {
    const { canvas, drawing } = setup();
    const keyboard = fakePhoneKeyboard();
    drawing.changeCanvas({ zoom: 3, at: { x: 800, y: 600 } });
    const before = placeOf(canvas, drawing);
    const corner = drawing.pointOf({ clientX: before.left, clientY: before.top });
    press(canvas, 600, 540);
    keyboard.open(KEYBOARD_TOP);
    await userEvent.keyboard("Hello there{Enter}you");
    const caret = endOfText(field());
    expect(caret.bottom).toBeLessThanOrEqual(KEYBOARD_TOP);
    expect(caret.x).toBeLessThanOrEqual(before.right);
    await userEvent.keyboard("{Escape}");
    expect(placeOf(canvas, drawing)).toEqual(before);
    expect(drawing.pointOf({ clientX: before.left, clientY: before.top })).toEqual(corner);
  });

  it("where the browser brings the caret into view itself, the canvas is not shifted as well", () => {
    const { canvas, drawing } = setup();
    const keyboard = fakePhoneKeyboard();
    const before = placeOf(canvas, drawing);
    press(canvas, 200, 560);
    keyboard.open(KEYBOARD_TOP);
    expect(placeOf(canvas, drawing).top).toBeLessThan(before.top);
    keyboard.pan(130);
    expect(placeOf(canvas, drawing)).toEqual(before);
  });

  it("the words of a text that is edited again come above the keyboard too", () => {
    const { canvas, drawing } = setup();
    const keyboard = fakePhoneKeyboard();
    drawing.update([
      {
        d: "M0 0H100V24H0Z",
        text: { value: "Hello", size: SIZE, family: "sans-serif" },
        style: { fillStyle: "#000" },
        transform: [1, 0, 0, 1, 200, 560],
      },
    ]);
    drawing.tool = editTool();
    const before = placeOf(canvas, drawing);
    press(canvas, 220, 570);
    press(canvas, 220, 570);
    keyboard.open(KEYBOARD_TOP);
    expect(endOfText(field()).bottom).toBeLessThanOrEqual(KEYBOARD_TOP);
    drawing.finishTool();
    expect(placeOf(canvas, drawing)).toEqual(before);
  });
});
// 時間を測るための一時的な行
