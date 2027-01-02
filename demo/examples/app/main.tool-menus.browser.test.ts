import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { cdp, server, userEvent } from "vitest/browser";
import { drawLine, frames, key, setup } from "../../testing/app-main-mount.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually, laidOut } from "../../testing/wait.ts";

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
  const newPage = () => root.querySelector<HTMLButtonElement>(".p2d-new-page button");
  const draw = () =>
    userEvent.dragAndDrop(canvas, canvas, {
      sourcePosition: { x: 200, y: 150 },
      targetPosition: { x: 320, y: 260 },
    });
  const paths = () =>
    Object.values(
      (app.drawing.toJSON() as unknown as { shapes: Record<string, { d: string }> }).shapes,
    ).map((shape) => shape.d.replace(/[^a-z]/gi, ""));
  return { face, more, menu, isOpen, item, newPage, draw, paths };
}

function mount(options: DrawingAppOptions = {}, width = 1000, height = 640) {
  const mounted = setup(options, width, height);
  Reflect.deleteProperty(mounted.canvas, "setPointerCapture");
  return { ...mounted, ...parts(mounted) };
}

// Chromium makes the click from the touches by itself, and may answer touchEnd before it sends the click
async function tap(element: Element) {
  let clicked = false;
  const onClick = () => {
    clicked = true;
  };
  element.addEventListener("click", onClick, { once: true });
  await laidOut();
  await frames();
  const box = element.getBoundingClientRect();
  const point = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  await cdp().send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await cdp().send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await eventually(() =>
    expect(clicked, `the tap on ${element.outerHTML.slice(0, 120)} became a click`).toBe(true),
  );
  await frames();
}

async function touchScreen() {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  later(() => void cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false }));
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
});

describe("New page", () => {
  const onTop = (root: Element) =>
    [...root.querySelectorAll(".p2d-history button, .p2d-app-files button")].map((b) =>
      b.getAttribute("aria-label"),
    );

  it("is before Insert image, away from Undo and Redo, and in no menu of the tools", () => {
    for (const tools of [undefined, ["pen", "eraser"], ["pen", "rect"]] as const) {
      const { root } = mount(tools ? { tools } : {});
      expect(onTop(root).slice(0, 4)).toEqual(["Undo", "Redo", "New page", "Insert image"]);
      expect(root.querySelector('.p2d-tool-menu [role="menuitem"]')).toBeNull();
      expect(root.querySelector(".p2d-tool-menu hr")).toBeNull();
    }
  });

  it("gives one eraser no menu", () => {
    const { more } = mount({ tools: ["pen", "eraser"] });
    expect(more("Eraser")).toBeNull();
  });

  it.runIf(server.browser === "chromium")(
    "empties the drawing in one tap, keeps the tool and the paper, and one Undo brings all back",
    async () => {
      await touchScreen();
      const { app, root, canvas, newPage, part } = mount({}, 390, 700);
      canvas.setPointerCapture = () => {};
      for (let i = 0; i < 3; i++) drawLine(canvas);
      key(root, { key: "e" });
      const paper = [app.drawing.width, app.drawing.height];
      await tap(newPage()!);
      expect(app.drawing.shapes).toHaveLength(0);
      expect(part(".p2d-notice-box")!.textContent).toBe("Started a new pageUndo");
      expect(app.tool).toBe("eraser");
      expect([app.drawing.width, app.drawing.height]).toEqual(paper);
      await tap(part(".p2d-notice-undo")!);
      expect(app.drawing.shapes).toHaveLength(3);
    },
  );

  it("gives the focus to the app when it had it, so that the keys of Undo still work", async () => {
    const { app, root, canvas, newPage } = mount();
    canvas.setPointerCapture = () => {};
    drawLine(canvas);
    newPage()!.focus();
    await userEvent.keyboard("{Enter}");
    expect(app.drawing.shapes).toHaveLength(0);
    expect(document.activeElement).toBe(root);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(app.drawing.shapes).toHaveLength(1);
  });

  it("is disabled while there is no shape", () => {
    const { app, canvas, newPage } = mount();
    expect(newPage()!.disabled).toBe(true);
    canvas.setPointerCapture = () => {};
    drawLine(canvas);
    expect(newPage()!.disabled).toBe(false);
    app.drawing.undo();
    expect(newPage()!.disabled).toBe(true);
  });

  it("is nowhere with `clear: false`", () => {
    const { root, newPage } = mount({ clear: false });
    expect(newPage()).toBeNull();
    expect(onTop(root).slice(0, 3)).toEqual(["Undo", "Redo", "Insert image"]);
  });

  it("stays without Undo and Redo", () => {
    const { root } = mount({ undo: false });
    expect(root.querySelector(".p2d-history")).toBeNull();
    expect(onTop(root)[0]).toBe("New page");
  });

  it("removes nothing when the app is destroyed while confirmClear is asking", async () => {
    let answer: (yes: boolean) => void = () => {};
    const { app, canvas, newPage } = mount({
      confirmClear: () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    });
    canvas.setPointerCapture = () => {};
    drawLine(canvas);
    newPage()!.click();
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
