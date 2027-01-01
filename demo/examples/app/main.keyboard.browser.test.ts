import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { fire, frames, key, setup } from "../../testing/app-main-mount.ts";
import { endOfText, fakePhoneKeyboard } from "../../testing/keyboard.ts";
import { paperBox } from "../../testing/paper.ts";

const KEYBOARD_TOP = 360;

const kinds: [string, DrawingAppOptions][] = [
  ["an infinite canvas", {}],
  ["a sheet", { width: 800, height: 600 }],
];

describe("typing in the app on a phone with its keyboard open", () => {
  for (const [kind, options] of kinds) {
    it(`keeps the caret in sight on ${kind}, and puts everything back at the end`, async () => {
      const { root, canvas, part, app } = setup(options, 390, 700);
      await frames();
      const keyboard = fakePhoneKeyboard();
      const stage = part(".p2d-app-stage") as HTMLElement;
      const paper = part(".p2d-app-paper");
      const places = () => ({
        canvas: canvas.getBoundingClientRect().toJSON(),
        paper: paper?.getBoundingClientRect().toJSON(),
        scrolled: [stage.scrollLeft, stage.scrollTop, root.scrollLeft, root.scrollTop],
        corner: app.drawing.pointOf({ clientX: 0, clientY: 0 }),
      });
      const before = places();
      key(canvas, { key: "t" });
      fire(canvas, "pointerdown", [0.5, 0.9]);
      fire(canvas, "pointerup", [0.5, 0.9]);
      keyboard.open(KEYBOARD_TOP);
      const field = root.querySelector("textarea") as HTMLTextAreaElement;
      const inSight = () => {
        const caret = endOfText(field);
        const room = stage.getBoundingClientRect();
        expect(caret.bottom).toBeLessThanOrEqual(KEYBOARD_TOP);
        expect(caret.top).toBeGreaterThanOrEqual(room.top);
        expect(caret.x).toBeLessThanOrEqual(room.right);
        expect(caret.x).toBeGreaterThanOrEqual(room.left);
        if (options.width) {
          const frame = (paper as HTMLElement).getBoundingClientRect();
          expect(frame.top).toBeCloseTo(paperBox(canvas).top, 0);
          expect(frame.left).toBeCloseTo(paperBox(canvas).left, 0);
        }
      };
      await frames();
      inSight();
      await userEvent.keyboard("a line that is much too long for a phone, on and on");
      await frames();
      inSight();
      await userEvent.keyboard("{Enter}and one more");
      await frames();
      inSight();
      await userEvent.keyboard("{Escape}");
      await frames();
      expect(places()).toEqual(before);
    });
  }

  it("keeps the caret in sight in a text that is edited before the Text tool was ever picked", async () => {
    const { root, canvas, app } = setup({}, 390, 700);
    await frames();
    const keyboard = fakePhoneKeyboard();
    app.drawing.update([
      {
        d: "M0 0H50V24H0Z",
        style: { fillStyle: "#000" },
        text: { value: "Hello", size: 20, family: "sans-serif" },
        transform: [1, 0, 0, 1, 100, 450],
      },
    ]);
    key(canvas, { key: "a" });
    expect(app.tool).toBe("select");
    const { width, height } = canvas.getBoundingClientRect();
    const onTheText: [number, number] = [120 / width, 462 / height];
    for (let presses = 0; presses < 2; presses++) {
      fire(canvas, "pointerdown", onTheText);
      fire(canvas, "pointerup", onTheText);
    }
    keyboard.open(KEYBOARD_TOP);
    const field = root.querySelector("textarea") as HTMLTextAreaElement;
    expect(endOfText(field).bottom).toBeLessThanOrEqual(KEYBOARD_TOP);
  });
});
// 時間を測るための一時的な行
