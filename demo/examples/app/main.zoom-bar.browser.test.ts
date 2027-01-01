import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { server, userEvent } from "vitest/browser";
import { frames, setup } from "../../testing/app-main-mount.ts";
import { paperBox } from "../../testing/paper.ts";
import { eventually } from "../../testing/wait.ts";

const PAPER: DrawingAppOptions = { width: 1280, height: 960 };

const SIZES = [
  ["a wide app", 1280, 800],
  ["a phone", 390, 844],
  ["a low and wide room", 844, 390],
] as const;

async function open(options: DrawingAppOptions = PAPER, width = 1280, height = 800) {
  const mounted = setup(options, width, height);
  await frames();
  const { part } = mounted;
  const level = part(".p2d-zoom-level") as HTMLButtonElement;
  const panel = part(".p2d-zoom-panel") as HTMLElement;
  const stage = part(".p2d-app-stage") as HTMLElement;
  const isOpen = () => panel.matches(":popover-open");
  const names = () => [...panel.querySelectorAll("button")].map((b) => b.ariaLabel);
  const press = async () => {
    await userEvent.click(level);
    await eventually(() => expect(panel.contains(document.activeElement)).toBe(true));
  };
  return { ...mounted, level, panel, stage, isOpen, names, press };
}

describe("the zoom of the app", () => {
  for (const [name, width, height] of SIZES) {
    it(`is one button beside the canvas, not over it, and the paper gets the whole room, in ${name}`, async () => {
      const { root, canvas, level, panel, stage } = await open(PAPER, width, height);
      expect(level.textContent).toBe("100%");
      expect(panel.checkVisibility()).toBe(false);
      const room = stage.getBoundingClientRect();
      const at = level.getBoundingClientRect();
      const beside = at.bottom <= room.top || at.left >= room.right;
      expect(beside).toBe(true);
      expect(stage.querySelector(".p2d-zoom")).toBeNull();
      expect(root.querySelectorAll(".p2d-zoom")).toHaveLength(1);
      expect(canvas.getBoundingClientRect().height).toBeCloseTo(room.height, 0);
      const paper = paperBox(canvas);
      const fills =
        Math.abs(paper.width - room.width) < 2 || Math.abs(paper.height - room.height) < 2;
      expect(fills).toBe(true);
    });

    it(`opens its buttons on a press, inside the screen, in ${name}`, async () => {
      const { level, panel, isOpen, names, press } = await open(PAPER, width, height);
      expect(level.getAttribute("aria-expanded")).toBe("false");
      expect(level.getAttribute("aria-label")).toBe("Zoom 100%");
      await press();
      expect(isOpen()).toBe(true);
      expect(level.getAttribute("aria-expanded")).toBe("true");
      expect(panel.getAttribute("aria-label")).toBe("Zoom");
      expect(names()).toEqual(["Zoom out", "Back to 100%", "Zoom in"]);
      const at = panel.getBoundingClientRect();
      expect(at.left).toBeGreaterThanOrEqual(0);
      expect(at.top).toBeGreaterThanOrEqual(0);
      expect(at.right).toBeLessThanOrEqual(width);
      expect(at.bottom).toBeLessThanOrEqual(height);
    });
  }

  it("has a button that shows everything on a canvas without edges", async () => {
    const { names } = await open({});
    expect(names()).toEqual(["Zoom out", "Back to 100%", "Zoom in", "Show everything"]);
  });

  it("zooms in, out and back, and stays open while its buttons are pressed", async () => {
    const { app, level, isOpen, button, press } = await open();
    await press();
    await userEvent.click(button("Zoom in") as HTMLButtonElement);
    await userEvent.click(button("Zoom in") as HTMLButtonElement);
    expect(app.drawing.view.zoom).toBe(1.5625);
    expect(level.textContent).toBe("156%");
    await userEvent.click(button("Zoom out") as HTMLButtonElement);
    expect(app.drawing.view.zoom).toBe(1.25);
    await userEvent.click(button("Back to 100%") as HTMLButtonElement);
    expect(app.drawing.view.zoom).toBe(1);
    expect(level.textContent).toBe("100%");
    expect(isOpen()).toBe(true);
  });

  it("closes on Escape, and gives the focus back to its button", async () => {
    const { level, isOpen, press } = await open();
    await press();
    await userEvent.keyboard("{Escape}");
    expect(isOpen()).toBe(false);
    expect(level.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(level);
  });

  it("closes on a press outside, and gives the focus back to its button", async () => {
    const { stage, level, isOpen, press } = await open();
    await press();
    await userEvent.click(stage, { position: { x: 5, y: 300 } });
    await eventually(() => expect(isOpen()).toBe(false));
    await eventually(() => expect(document.activeElement).toBe(level));
  });

  // A press on a control does not focus it in Safari
  it.skipIf(server.browser === "webkit")(
    "leaves the focus on what a press outside put it on",
    async () => {
      const { isOpen, press, part } = await open();
      await press();
      await userEvent.click(part(".p2d-tool[data-tool=line]") as HTMLElement);
      await eventually(() => expect(isOpen()).toBe(false));
      await frames();
      expect(document.activeElement).toBe(part(".p2d-toolbar input[value=line]"));
    },
  );
});
// 時間を測るための一時的な行
