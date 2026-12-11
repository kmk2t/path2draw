import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { axeViolations, box, drag, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the buttons undo and redo the history of a real drawing
import { draw } from "../index.ts";
// colocation-ignore: the buttons follow the drawing and the disabled state of a real editor
import { createEditor, type EditorOptions } from "./editor.ts";
import { mountHistory } from "./history.ts";
// colocation-ignore: the editor needs the real tools to draw the lines that are undone
import { allTools } from "./tools.ts";

const LINE: [number, number][] = [
  [100, 100],
  [200, 150],
  [300, 300],
];

function setup(
  options: Partial<EditorOptions> = {},
  partOptions: Parameters<typeof mountHistory>[2] = {},
) {
  const { canvas, drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools: allTools(), ...options });
  const container = box();
  const history = mountHistory(container, editor, partOptions);
  later(() => {
    history.destroy();
    editor.destroy();
  });
  const button = (name: string) =>
    history.element.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
  const disabled = () =>
    [...history.element.querySelectorAll("button")]
      .filter((b) => b.disabled)
      .map((b) => b.getAttribute("aria-label"));
  return { canvas, drawing, editor, container, history, button, disabled };
}

describe("mountHistory", () => {
  it("adds Undo, Redo and Clear buttons to the container, all disabled on an empty drawing", () => {
    const { container, history, disabled } = setup();
    expect(history.element.parentElement).toBe(container);
    expect(history.element.getAttribute("role")).toBe("group");
    expect(history.element.getAttribute("aria-label")).toBe("History");
    const buttons = [...history.element.querySelectorAll("button")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Undo", "Redo", "Clear"]);
    expect(buttons.every((b) => b.type === "button" && b.querySelector("svg"))).toBe(true);
    expect(disabled()).toEqual(["Undo", "Redo", "Clear"]);
  });

  it("puts the shortcut in the title: Ctrl on Windows and Linux, the Command sign on a Mac", () => {
    const { button } = setup();
    expect(button("Undo").title).toMatch(/^Undo \((Ctrl\+Z|⌘Z)\)$/);
    expect(button("Redo").title).toMatch(/^Redo \((Ctrl\+Shift\+Z|⌘⇧Z)\)$/);
    expect(button("Clear").title).toBe("Clear");
  });

  it("enables the buttons that can do something, and follows Undo and Redo", async () => {
    const { canvas, drawing, button, disabled } = setup();

    drag(canvas, LINE);
    expect(disabled()).toEqual(["Redo"]);

    await userEvent.click(button("Undo"));
    expect(drawing.paths).toHaveLength(0);
    expect(disabled()).toEqual(["Undo", "Clear"]);

    await userEvent.click(button("Redo"));
    expect(drawing.paths).toHaveLength(1);
    expect(disabled()).toEqual(["Redo"]);
  });

  it("removes every shape with Clear, and Undo brings them back", async () => {
    const { canvas, drawing, button } = setup();
    drag(canvas, LINE);
    drag(canvas, LINE.toReversed());

    await userEvent.click(button("Clear"));
    expect(drawing.paths).toHaveLength(0);

    await userEvent.click(button("Undo"));
    expect(drawing.paths).toHaveLength(2);
  });

  it("keeps the drawing when confirmClear returns false, and clears it when it returns true", async () => {
    const answers = [false, true];
    const confirmClear = vi.fn(() => answers.shift() as boolean);
    const { canvas, drawing, button } = setup({}, { confirmClear });
    drag(canvas, LINE);

    await userEvent.click(button("Clear"));
    expect(confirmClear).toHaveBeenCalledTimes(1);
    expect(drawing.paths).toHaveLength(1);

    await userEvent.click(button("Clear"));
    expect(confirmClear).toHaveBeenCalledTimes(2);
    expect(drawing.paths).toHaveLength(0);
    await userEvent.click(button("Undo"));
    expect(drawing.paths).toHaveLength(1);
  });

  it("waits for a promise from confirmClear", async () => {
    const { canvas, drawing, button } = setup({}, { confirmClear: () => Promise.resolve(false) });
    drag(canvas, LINE);
    await userEvent.click(button("Clear"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(drawing.paths).toHaveLength(1);

    const yes = setup({}, { confirmClear: () => Promise.resolve(true) });
    drag(yes.canvas, LINE);
    await userEvent.click(yes.button("Clear"));
    await vi.waitFor(() => expect(yes.drawing.paths).toHaveLength(0));
  });

  it("does not clear if the part was destroyed while the question was open", async () => {
    let answer: (yes: boolean) => void = () => {};
    const { canvas, drawing, button, history } = setup(
      {},
      {
        confirmClear: () =>
          new Promise<boolean>((resolve) => {
            answer = resolve;
          }),
      },
    );
    drag(canvas, LINE);
    await userEvent.click(button("Clear"));
    history.destroy();
    answer(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(drawing.paths).toHaveLength(1);
  });

  it("leaves out the Clear button with `clear: false`", () => {
    const { history } = setup({}, { clear: false });
    expect(
      [...history.element.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")),
    ).toEqual(["Undo", "Redo"]);
  });

  it("is disabled while the editor is", () => {
    const { canvas, editor, history, disabled } = setup();
    drag(canvas, LINE);
    editor.disabled = true;
    expect(disabled()).toEqual(["Undo", "Redo", "Clear"]);
    expect(history.element.querySelector("button")?.matches(":disabled")).toBe(true);
    editor.disabled = false;
    expect(disabled()).toEqual(["Redo"]);
  });

  it("uses the words of the editor", () => {
    const { history, button } = setup({ lang: "ja" });
    expect(history.element.getAttribute("aria-label")).toBe("操作");
    expect(button("元に戻す").title).toMatch(/^元に戻す \((Ctrl\+Z|⌘Z)\)$/);
    expect(button("やり直す")).not.toBeNull();
    expect(button("全部消す")).not.toBeNull();
  });

  it("stops following the drawing on destroy", () => {
    const { canvas, history, button } = setup();
    const undo = button("Undo");
    history.destroy();
    expect(history.element.isConnected).toBe(false);
    drag(canvas, LINE);
    expect(undo.disabled).toBe(true);
  });

  it("has no accessibility problems that axe-core finds, light or dark, enabled or disabled", async () => {
    for (const theme of ["light", "dark"]) {
      const { canvas, editor, container } = setup();
      drag(canvas, LINE);
      container.dataset.p2dTheme = theme;
      container.style.background = theme === "dark" ? "#15171a" : "#ffffff";
      expect(await axeViolations(container)).toEqual([]);
      editor.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
    }
  });
});
