import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { dragOn, LINE, mountApp, theme } from "../../testing/app-layers-mount.ts";
import { frames } from "../../testing/page.ts";
import { axeViolations } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

function setup(options: DrawingAppOptions = {}) {
  const parts = mountApp({ tools: ["pen", "rect"], ...options });
  const history = parts.root.querySelector<HTMLElement>(".p2d-history") as HTMLElement;
  const button = (name: string) =>
    history.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`) as HTMLButtonElement;
  const disabled = () =>
    [...history.querySelectorAll("button")]
      .filter((b) => b.disabled)
      .map((b) => b.getAttribute("aria-label"));
  return { ...parts, history, button, disabled };
}

describe("the history buttons of the app", () => {
  it("has Undo, Redo and Clear buttons, all disabled on an empty drawing", () => {
    const { history, disabled } = setup();
    expect(history.getAttribute("role")).toBe("group");
    expect(history.getAttribute("aria-label")).toBe("History");
    const buttons = [...history.querySelectorAll("button")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Undo",
      "Redo",
      "Erase everything",
    ]);
    expect(buttons.every((b) => b.type === "button" && b.querySelector("svg"))).toBe(true);
    expect(disabled()).toEqual(["Undo", "Redo", "Erase everything"]);
  });

  it("puts the shortcut in the title: Ctrl on Windows and Linux, the Command sign on a Mac", () => {
    const { button } = setup();
    expect(button("Undo").title).toMatch(/^Undo \((Ctrl\+Z|⌘Z)\)$/);
    expect(button("Redo").title).toMatch(/^Redo \((Ctrl\+Shift\+Z|⌘⇧Z)\)$/);
    expect(button("Erase everything").title).toBe("Erase everything");
  });

  it("enables the buttons that can do something, and follows Undo and Redo", async () => {
    const { canvas, drawing, button, disabled } = setup();

    dragOn(canvas, LINE);
    expect(disabled()).toEqual(["Redo"]);

    await userEvent.click(button("Undo"));
    expect(drawing.shapes).toHaveLength(0);
    expect(disabled()).toEqual(["Undo", "Erase everything"]);

    await userEvent.click(button("Redo"));
    expect(drawing.shapes).toHaveLength(1);
    expect(disabled()).toEqual(["Redo"]);
  });

  it("removes every shape with Clear, and Undo brings them back", async () => {
    const { canvas, drawing, button } = setup();
    dragOn(canvas, LINE);
    dragOn(canvas, LINE.toReversed());

    await userEvent.click(button("Erase everything"));
    expect(drawing.shapes).toHaveLength(0);

    await userEvent.click(button("Undo"));
    expect(drawing.shapes).toHaveLength(2);
  });

  it("keeps the drawing when confirmClear returns false, and clears it when it returns true", async () => {
    const answers = [false, true];
    const confirmClear = vi.fn(() => answers.shift() as boolean);
    const { canvas, drawing, button } = setup({ confirmClear });
    dragOn(canvas, LINE);

    await userEvent.click(button("Erase everything"));
    expect(confirmClear).toHaveBeenCalledTimes(1);
    expect(drawing.shapes).toHaveLength(1);

    await userEvent.click(button("Erase everything"));
    expect(confirmClear).toHaveBeenCalledTimes(2);
    expect(drawing.shapes).toHaveLength(0);
    await userEvent.click(button("Undo"));
    expect(drawing.shapes).toHaveLength(1);
  });

  it("waits for a promise from confirmClear", async () => {
    const { canvas, drawing, button } = setup({ confirmClear: () => Promise.resolve(false) });
    dragOn(canvas, LINE);
    await userEvent.click(button("Erase everything"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(drawing.shapes).toHaveLength(1);

    const yes = setup({ confirmClear: () => Promise.resolve(true) });
    dragOn(yes.canvas, LINE);
    await userEvent.click(yes.button("Erase everything"));
    await eventually(() => expect(yes.drawing.shapes).toHaveLength(0));
  });

  it("does not clear if the app was destroyed while the question was open", async () => {
    let answer: (yes: boolean) => void = () => {};
    const { canvas, drawing, button, app } = setup({
      confirmClear: () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    });
    dragOn(canvas, LINE);
    await userEvent.click(button("Erase everything"));
    app.destroy();
    answer(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(drawing.shapes).toHaveLength(1);
  });

  it("leaves out the Clear button with clear: false", () => {
    const { history } = setup({ clear: false });
    expect(
      [...history.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")),
    ).toEqual(["Undo", "Redo"]);
  });

  it("is disabled while the app is", () => {
    const { canvas, app, history, disabled } = setup();
    dragOn(canvas, LINE);
    app.disabled = true;
    expect(disabled()).toEqual(["Undo", "Redo", "Erase everything"]);
    expect(history.querySelector("button")?.matches(":disabled")).toBe(true);
    app.disabled = false;
    expect(disabled()).toEqual(["Redo"]);
  });

  it("uses the words of lang", () => {
    const { history, button } = setup({ lang: "ja" });
    expect(history.getAttribute("aria-label")).toBe("操作");
    expect(button("元に戻す").title).toMatch(/^元に戻す \((Ctrl\+Z|⌘Z)\)$/);
    expect(button("やり直す")).not.toBeNull();
    expect(button("全部消す")).not.toBeNull();
  });

  it("has no accessibility problems that axe-core finds, light or dark, enabled or disabled", async () => {
    for (const name of ["light", "dark"] as const) {
      const { canvas, app, container } = setup({ theme: name });
      dragOn(canvas, LINE);
      theme(container, name);
      await frames();
      expect(await axeViolations(container)).toEqual([]);
      app.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
    }
  });
});
