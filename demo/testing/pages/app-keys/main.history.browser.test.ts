import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { dragOn, LINE, mountApp, theme } from "../../app-layers-mount.ts";
import { frames } from "../../page.ts";
import { axeViolations } from "../../ui.ts";
import { eventually } from "../../wait.ts";

function setup(options: DrawingAppOptions = {}) {
  const parts = mountApp({ tools: ["pen", "rect"], ...options });
  const history = parts.root.querySelector<HTMLElement>(".p2d-history") as HTMLElement;
  const buttons = () => [
    ...parts.root.querySelectorAll<HTMLButtonElement>(".p2d-history button, .p2d-new-page button"),
  ];
  const button = (name: string) =>
    buttons().find((b) => b.getAttribute("aria-label") === name) as HTMLButtonElement;
  const disabled = () =>
    buttons()
      .filter((b) => b.disabled)
      .map((b) => b.getAttribute("aria-label"));
  return { ...parts, history, buttons, button, disabled };
}

describe("the history buttons of the app", () => {
  it("has Undo, Redo and Clear buttons, all disabled on an empty drawing", () => {
    const { history, buttons, disabled } = setup();
    expect(history.getAttribute("role")).toBe("group");
    expect(history.getAttribute("aria-label")).toBe("History");
    expect(buttons().map((b) => b.getAttribute("aria-label"))).toEqual([
      "Undo",
      "Redo",
      "New page",
    ]);
    expect(buttons().every((b) => b.type === "button" && b.querySelector("svg"))).toBe(true);
    expect(disabled()).toEqual(["Undo", "Redo", "New page"]);
  });

  it("puts the shortcut in the title: Ctrl on Windows and Linux, the Command sign on a Mac", () => {
    const { button } = setup();
    expect(button("Undo").title).toMatch(/^Undo \((Ctrl\+Z|⌘Z)\)$/);
    expect(button("Redo").title).toMatch(/^Redo \((Ctrl\+Shift\+Z|⌘⇧Z)\)$/);
    expect(button("New page").title).toBe("New page");
  });

  it("enables the buttons that can do something, and follows Undo and Redo", async () => {
    const { canvas, drawing, button, disabled } = setup();

    dragOn(canvas, LINE);
    expect(disabled()).toEqual(["Redo"]);

    await userEvent.click(button("Undo"));
    expect(drawing.shapes).toHaveLength(0);
    expect(disabled()).toEqual(["Undo", "New page"]);

    await userEvent.click(button("Redo"));
    expect(drawing.shapes).toHaveLength(1);
    expect(disabled()).toEqual(["Redo"]);
  });

  it("keeps the keys of the app after the last Undo and the last Redo with the keyboard", async () => {
    const { canvas, drawing, root, button, disabled } = setup();
    dragOn(canvas, LINE);

    button("Undo").focus();
    await userEvent.keyboard("{Enter}");
    expect(disabled()).toEqual(["Undo", "New page"]);
    expect(document.activeElement).toBe(root);
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    expect(drawing.shapes).toHaveLength(1);

    await userEvent.keyboard("{Control>}z{/Control}");
    button("Redo").focus();
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement).toBe(root);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(drawing.shapes).toHaveLength(0);
  });

  it("removes every shape with Clear, and Undo brings them back", async () => {
    const { canvas, drawing, button } = setup();
    dragOn(canvas, LINE);
    dragOn(canvas, LINE.toReversed());

    await userEvent.click(button("New page"));
    expect(drawing.shapes).toHaveLength(0);

    await userEvent.click(button("Undo"));
    expect(drawing.shapes).toHaveLength(2);
  });

  it("keeps the drawing when confirmClear returns false, and clears it when it returns true", async () => {
    const answers = [false, true];
    const confirmClear = vi.fn(() => answers.shift() as boolean);
    const { canvas, drawing, button } = setup({ confirmClear });
    dragOn(canvas, LINE);

    await userEvent.click(button("New page"));
    expect(confirmClear).toHaveBeenCalledTimes(1);
    expect(drawing.shapes).toHaveLength(1);

    await userEvent.click(button("New page"));
    expect(confirmClear).toHaveBeenCalledTimes(2);
    expect(drawing.shapes).toHaveLength(0);
    await userEvent.click(button("Undo"));
    expect(drawing.shapes).toHaveLength(1);
  });

  it("waits for a promise from confirmClear", async () => {
    const { canvas, drawing, button } = setup({ confirmClear: () => Promise.resolve(false) });
    dragOn(canvas, LINE);
    await userEvent.click(button("New page"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(drawing.shapes).toHaveLength(1);

    const yes = setup({ confirmClear: () => Promise.resolve(true) });
    dragOn(yes.canvas, LINE);
    await userEvent.click(yes.button("New page"));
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
    await userEvent.click(button("New page"));
    app.destroy();
    answer(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(drawing.shapes).toHaveLength(1);
  });

  it("leaves out the Clear button with clear: false", () => {
    const { buttons } = setup({ clear: false });
    expect(buttons().map((b) => b.getAttribute("aria-label"))).toEqual(["Undo", "Redo"]);
  });

  it("is disabled while the app is", () => {
    const { canvas, app, history, disabled } = setup();
    dragOn(canvas, LINE);
    app.disabled = true;
    expect(disabled()).toEqual(["Undo", "Redo", "New page"]);
    expect(history.querySelector("button")?.matches(":disabled")).toBe(true);
    app.disabled = false;
    expect(disabled()).toEqual(["Redo"]);
  });

  it("uses the words of lang", () => {
    const { history, button } = setup({ lang: "ja" });
    expect(history.getAttribute("aria-label")).toBe("操作");
    expect(button("元に戻す").title).toMatch(/^元に戻す \((Ctrl\+Z|⌘Z)\)$/);
    expect(button("やり直す")).not.toBeNull();
    expect(button("新しいページ")).not.toBeNull();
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
