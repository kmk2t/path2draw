import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { cdp, server, userEvent } from "vitest/browser";
import { drawLine, frames, key, setup } from "../../testing/app-main-mount.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

type Mounted = ReturnType<typeof setup>;

function parts({ root, app, canvas }: Mounted) {
  const face = (tool: string) =>
    root.querySelector<HTMLElement>(`.p2d-tool[data-tool="${tool}"] .p2d-tool-face`)!;
  const more = (group: string) =>
    root.querySelector<HTMLButtonElement>(`.p2d-tool-more[aria-label="${group}"]`)!;
  const menu = (group: string) =>
    root.querySelector<HTMLElement>(`.p2d-tool-menu[aria-label="${group}"]`)!;
  const isOpen = (group: string) => menu(group).matches(":popover-open");
  const item = (value: string) =>
    root.querySelector<HTMLButtonElement>(`.p2d-tool-menu [value="${value}"]`)!;
  const eraseAll = () =>
    [...root.querySelectorAll<HTMLButtonElement>('.p2d-tool-menu [role="menuitem"]')].find(
      (button) => button.textContent === "Erase everything",
    );
  const draw = () =>
    userEvent.dragAndDrop(canvas, canvas, {
      sourcePosition: { x: 200, y: 150 },
      targetPosition: { x: 320, y: 260 },
    });
  const paths = () =>
    Object.values(
      (app.drawing.toJSON() as unknown as { shapes: Record<string, { d: string }> }).shapes,
    ).map((shape) => shape.d.replace(/[^a-z]/gi, ""));
  return { face, more, menu, isOpen, item, eraseAll, draw, paths };
}

function mount(options: DrawingAppOptions = {}, width = 1000, height = 640) {
  const mounted = setup(options, width, height);
  Reflect.deleteProperty(mounted.canvas, "setPointerCapture");
  return { ...mounted, ...parts(mounted) };
}

describe("a press of the mouse on a tool that has kinds", () => {
  it("picks the tool and opens its menu, and a second press closes it", async () => {
    const { app, face, isOpen, more } = mount();
    await userEvent.click(face("rect"));
    expect(app.tool).toBe("rect");
    await eventually(() => expect(isOpen("Shapes")).toBe(true));
    expect(more("Shapes").getAttribute("aria-expanded")).toBe("true");
    await userEvent.click(face("rect"));
    await frames();
    expect(isOpen("Shapes")).toBe(false);
    expect(more("Shapes").getAttribute("aria-expanded")).toBe("false");
  });

  it("closes the menu when a line starts, and the first line is drawn", async () => {
    const { face, isOpen, draw, paths } = mount();
    await userEvent.click(face("rect"));
    await eventually(() => expect(isOpen("Shapes")).toBe(true));
    await draw();
    expect(isOpen("Shapes")).toBe(false);
    expect(paths()).toEqual(["MLLLZ"]);
  });

  it("closes the menu at the press on the canvas, before the pointer is lifted", async () => {
    const { canvas, face, isOpen } = mount();
    await userEvent.click(face("rect"));
    await eventually(() => expect(isOpen("Shapes")).toBe(true));
    canvas.setPointerCapture = () => {};
    canvas.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, isPrimary: true }),
    );
    expect(isOpen("Shapes")).toBe(false);
  });

  it("draws a circle after Circle is picked in the menu", async () => {
    const { app, face, item, draw, paths } = mount();
    await userEvent.click(face("rect"));
    await userEvent.click(item("ellipse"));
    expect(app.tool).toBe("ellipse");
    await draw();
    expect(paths()).toEqual(["MAAZ"]);
  });

  it("does the same for the eraser, and leaves the menu closed for a tool without kinds", async () => {
    const { app, face, isOpen } = mount();
    await userEvent.click(face("eraser"));
    expect(app.tool).toBe("eraser");
    await eventually(() => expect(isOpen("Eraser")).toBe(true));
    await userEvent.click(face("pen"));
    await frames();
    expect(isOpen("Eraser")).toBe(false);
    expect(isOpen("Shapes")).toBe(false);
  });
});

describe.runIf(server.browser === "chromium")("a finger on a tool that has kinds", () => {
  // Chromium makes the click from the touches by itself, and may answer touchEnd before it sends the click
  async function tap(element: Element) {
    let clicked = false;
    const onClick = () => {
      clicked = true;
    };
    element.addEventListener("click", onClick, { once: true });
    const box = element.getBoundingClientRect();
    const point = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    await cdp().send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await cdp().send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await eventually(() => expect(clicked, "the tap became a click").toBe(true));
    await frames();
  }

  async function touchScreen() {
    await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    later(() => void cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false }));
  }

  it("opens the menu, closes it at a second tap, and draws at once with it open", async () => {
    await touchScreen();
    const { app, canvas, face, isOpen, paths } = mount({}, 390, 700);
    await tap(face("rect"));
    expect(app.tool).toBe("rect");
    expect(isOpen("Shapes")).toBe(true);
    await tap(face("rect"));
    expect(isOpen("Shapes")).toBe(false);
    await tap(face("rect"));
    expect(isOpen("Shapes")).toBe(true);

    const box = canvas.getBoundingClientRect();
    const at = (x: number, y: number) => ({ x: box.left + x, y: box.top + y });
    await cdp().send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [at(100, 150)],
    });
    await cdp().send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [at(220, 260)],
    });
    await cdp().send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await frames();
    expect(isOpen("Shapes")).toBe(false);
    expect(paths()).toEqual(["MLLLZ"]);
  });

  it("clears with a tap on the eraser and a tap on Erase everything", async () => {
    await touchScreen();
    const { app, canvas, face, eraseAll, part } = mount({}, 390, 700);
    canvas.setPointerCapture = () => {};
    drawLine(canvas);
    await tap(face("eraser"));
    await tap(eraseAll()!);
    expect(app.drawing.shapes).toHaveLength(0);
    await tap(part(".p2d-notice-undo")!);
    expect(app.drawing.shapes).toHaveLength(1);
  });
});

describe("the keyboard on the tools that have kinds", () => {
  it("does not open a menu when the arrow keys or a shortcut change the tool", async () => {
    const { app, root, isOpen } = mount();
    const pen = root.querySelector<HTMLInputElement>('.p2d-toolbar input[value="pen"]')!;
    pen.focus();
    for (let i = 0; i < 6 && app.tool !== "rect"; i++) await userEvent.keyboard("{ArrowRight}");
    expect(app.tool).toBe("rect");
    await frames();
    expect(isOpen("Shapes")).toBe(false);
    await userEvent.keyboard(" ");
    await frames();
    expect(isOpen("Shapes")).toBe(false);
    key(root, { key: "e" });
    await frames();
    expect(isOpen("Eraser")).toBe(false);
  });

  it.skipIf(server.browser === "webkit")(
    "reaches ▾ with Tab, opens with Enter and goes back with Escape",
    async () => {
      const { app, root, more, menu, isOpen } = mount({ tool: "rect" });
      root.querySelector<HTMLInputElement>('.p2d-toolbar input[value="rect"]')!.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(more("Shapes"));
      await userEvent.keyboard("{Enter}");
      await eventually(() => expect(menu("Shapes").contains(document.activeElement)).toBe(true));
      await userEvent.keyboard("{Escape}");
      expect(isOpen("Shapes")).toBe(false);
      expect(document.activeElement).toBe(more("Shapes"));
      expect(app.tool).toBe("rect");
    },
  );

  it("goes round a menu past Erase everything while there is nothing to erase", async () => {
    const { more, item } = mount({ tool: "eraser" });
    more("Eraser").focus();
    await userEvent.keyboard("{Enter}");
    await eventually(() => expect(document.activeElement).toBe(item("eraser")));
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(item("partEraser"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(item("eraser"));
  });
});

describe("Erase everything", () => {
  const inTheHistory = (root: Element) =>
    root.querySelector('.p2d-history button[aria-label="Erase everything"]');

  it("empties the drawing in two presses, offers Undo, and one Undo brings all back", async () => {
    const { app, canvas, face, eraseAll, part } = mount();
    canvas.setPointerCapture = () => {};
    for (let i = 0; i < 3; i++) drawLine(canvas);
    await userEvent.click(face("eraser"));
    await userEvent.click(eraseAll()!);
    expect(app.drawing.shapes).toHaveLength(0);
    expect(part(".p2d-notice-box")!.textContent).toBe("Everything erasedUndo");
    expect(app.tool).toBe("eraser");
    expect(document.activeElement).toBe(part('.p2d-tool[data-tool="eraser"] input') as HTMLElement);
    await userEvent.click(part(".p2d-notice-undo")!);
    expect(app.drawing.shapes).toHaveLength(3);
  });

  it("is disabled while there is no shape", () => {
    const { canvas, eraseAll, drawing } = (() => {
      const mounted = mount();
      return { ...mounted, drawing: mounted.app.drawing };
    })();
    expect(eraseAll()!.disabled).toBe(true);
    canvas.setPointerCapture = () => {};
    drawLine(canvas);
    expect(eraseAll()!.disabled).toBe(false);
    drawing.undo();
    expect(eraseAll()!.disabled).toBe(true);
  });

  it("is below a line, at the bottom of the menu of two erasers", () => {
    const { root, menu, eraseAll } = mount();
    expect(inTheHistory(root)).toBeNull();
    const children = [...menu("Eraser").children];
    expect(children.map((child) => child.getAttribute("role") ?? child.localName)).toEqual([
      "menuitemradio",
      "menuitemradio",
      "hr",
      "menuitem",
    ]);
    expect(children.at(-1)).toBe(eraseAll());
    expect(menu("Shapes").querySelector('[role="menuitem"]')).toBeNull();
  });

  it("is in a menu of its own with one eraser, which a press opens", async () => {
    const { root, face, menu, isOpen, eraseAll } = mount({ tools: ["pen", "eraser"] });
    expect(inTheHistory(root)).toBeNull();
    expect(menu("Eraser").querySelectorAll('[role="menuitemradio"]')).toHaveLength(1);
    expect(menu("Eraser").lastElementChild).toBe(eraseAll());
    await userEvent.click(face("eraser"));
    await eventually(() => expect(isOpen("Eraser")).toBe(true));
  });

  it("stays right of Redo without an eraser", () => {
    const { root, eraseAll } = mount({ tools: ["pen", "rect"] });
    expect(eraseAll()).toBeUndefined();
    const history = [...root.querySelectorAll(".p2d-history button")];
    expect(history.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Undo",
      "Redo",
      "Erase everything",
    ]);
  });

  it("is nowhere with `clear: false`, and one eraser then has no menu", () => {
    const two = mount({ clear: false });
    expect(two.eraseAll()).toBeUndefined();
    expect(inTheHistory(two.root)).toBeNull();
    expect(two.menu("Eraser").querySelector("hr")).toBeNull();
    const one = mount({ clear: false, tools: ["pen", "eraser"] });
    expect(one.more("Eraser")).toBeNull();
  });

  it("is in the menu without Undo and Redo, with no empty group on top", () => {
    const { root, eraseAll } = mount({ undo: false });
    expect(eraseAll()).toBeDefined();
    expect(root.querySelector(".p2d-history")).toBeNull();
  });

  it("removes nothing when the app is destroyed while confirmClear is asking", async () => {
    let answer: (yes: boolean) => void = () => {};
    const { app, canvas, eraseAll } = mount({
      confirmClear: () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    });
    canvas.setPointerCapture = () => {};
    drawLine(canvas);
    eraseAll()!.click();
    const { drawing } = app;
    app.destroy();
    answer(true);
    await new Promise((resolve) => setTimeout(resolve));
    expect(drawing.shapes).toHaveLength(1);
  });

  for (const theme of ["light", "dark"] as const) {
    it(`passes axe with the menu of the erasers open, ${theme}`, async () => {
      const { root, canvas, face, isOpen } = mount({ theme });
      canvas.setPointerCapture = () => {};
      drawLine(canvas);
      await userEvent.click(face("eraser"));
      await eventually(() => expect(isOpen("Eraser")).toBe(true));
      expect(await axeViolations(root)).toEqual([]);
    });
  }
});
