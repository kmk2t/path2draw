import { openDrawingAppDialog } from "path2draw/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, server } from "vitest/browser";
import { drawLine } from "../../testing/app-pages.ts";
import {
  open,
  pageButton,
  resetViewport,
  theDialog,
  WINDOW,
} from "../../testing/open-in-dialog-helpers.ts";
import { axeViolations } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

beforeEach(resetViewport);
afterEach(resetViewport);

const pointAt = (target: Element, type: string, x: number, y: number) => {
  const init = { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y };
  target.dispatchEvent(
    type === "click"
      ? new MouseEvent(type, init)
      : new PointerEvent(type, { ...init, isPrimary: true }),
  );
};

describe('size: "full"', () => {
  for (const [width, height] of [
    [WINDOW.width, WINDOW.height],
    [390, 844],
  ] as const) {
    it(`fills the viewport of ${width}×${height}`, async () => {
      await page.viewport(width, height);
      const { dialog, done } = await open();
      const box = dialog.getBoundingClientRect();
      expect([box.left, box.top, box.width, box.height]).toEqual([0, 0, width, height]);
      const bar = done.getBoundingClientRect();
      expect(bar.right).toBeLessThanOrEqual(width);
      expect(bar.height).toBeGreaterThanOrEqual(44);
    });
  }
});

describe('size: "small"', () => {
  it("opens with an animation: a fade, and a sheet from the bottom on a screen 390px wide", async () => {
    for (const [width, height, name] of [
      [WINDOW.width, WINDOW.height, "p2d-dialog-in"],
      [390, 844, "p2d-sheet-in"],
    ] as const) {
      await page.viewport(width, height);
      const result = openDrawingAppDialog({ size: "small" });
      const animations = theDialog().getAnimations();
      expect(animations.map((a) => (a as CSSAnimation).animationName)).toEqual([name]);
      await Promise.all(animations.map((a) => a.finished));
      (theDialog().querySelector(".p2d-dialog-cancel") as HTMLButtonElement).click();
      expect(await result).toBeNull();
    }
  });

  it("is a box of 400 × 480 in the middle without an anchor", async () => {
    const { dialog } = await open({ size: "small" });
    const box = dialog.getBoundingClientRect();
    expect([box.width, box.height]).toEqual([400, 480]);
    expect(box.left).toBeCloseTo((WINDOW.width - 400) / 2, 0);
    expect(box.top).toBeCloseTo((WINDOW.height - 480) / 2, 0);
  });

  it("opens under the anchor", async () => {
    const anchor = pageButton("Sign", "left:100px;top:40px;width:80px;height:40px");
    const { dialog } = await open({ size: "small", anchor });
    const box = dialog.getBoundingClientRect();
    expect(box.top).toBe(88);
    expect(box.left).toBe(100);
  });

  it("opens over an anchor at the bottom of the screen", async () => {
    const anchor = pageButton("Sign", "left:100px;bottom:20px;width:80px;height:40px");
    const { dialog } = await open({ size: "small", anchor });
    const box = dialog.getBoundingClientRect();
    expect(box.bottom).toBe(anchor.getBoundingClientRect().top - 8);
  });

  it("stays inside the screen with an anchor at the right edge, and follows a resize", async () => {
    const anchor = pageButton("Sign", "right:4px;top:40px;width:80px;height:40px");
    const { dialog } = await open({ size: "small", anchor });
    expect(dialog.getBoundingClientRect().right).toBe(WINDOW.width - 16);
    await page.viewport(1000, 800);
    await eventually(() => expect(dialog.getBoundingClientRect().right).toBe(1000 - 16));
  });

  it("is a sheet from the bottom on a screen 390px wide", async () => {
    await page.viewport(390, 844);
    const anchor = pageButton("Sign", "left:100px;top:40px;width:80px;height:40px");
    const { dialog } = await open({ size: "small", anchor });
    const box = dialog.getBoundingClientRect();
    expect([box.left, box.width, box.bottom, box.height]).toEqual([0, 390, 844, 480]);
  });

  it("closes on a click outside", async () => {
    const { result, dialog } = await open({ size: "small" });
    pointAt(dialog, "pointerdown", 10, 10);
    pointAt(dialog, "click", 10, 10);
    expect(await result).toBeNull();
  });

  it("stays open when a press inside ends outside", async () => {
    const { dialog } = await open({ size: "small" });
    const box = dialog.getBoundingClientRect();
    pointAt(dialog, "pointerdown", box.left + 20, box.top + 100);
    pointAt(dialog, "click", 10, 10);
    await new Promise((r) => setTimeout(r));
    expect(dialog.isConnected).toBe(true);
  });

  it("asks confirmCancel before a click outside closes a changed drawing", async () => {
    const confirmCancel = vi.fn(() => false);
    const { result, dialog, canvas, cancel } = await open({ size: "small", confirmCancel });
    drawLine(canvas);
    pointAt(dialog, "pointerdown", 10, 10);
    pointAt(dialog, "click", 10, 10);
    await eventually(() => expect(confirmCancel).toHaveBeenCalledTimes(1));
    expect(dialog.isConnected).toBe(true);
    confirmCancel.mockReturnValue(true);
    cancel.click();
    expect(await result).toBeNull();
  });
});

describe("axe-core finds no violation", () => {
  type Case = readonly ["full" | "small", "light" | "dark", "en" | "ja"];
  const everyCase: Case[] = (["full", "small"] as const).flatMap((size) =>
    (["light", "dark"] as const).flatMap((theme) =>
      (["en", "ja"] as const).map((labels): Case => [size, theme, labels]),
    ),
  );
  const eachSizeThemeAndLanguageOnce: Case[] = [
    ["full", "light", "en"],
    ["small", "dark", "ja"],
  ];
  const cases = server.browser === "chromium" ? everyCase : eachSizeThemeAndLanguageOnce;
  for (const [size, theme, labels] of cases) {
    it(`${size}, ${theme}, ${labels}`, async () => {
      const { dialog, canvas } = await open({ size, theme, lang: labels });
      drawLine(canvas);
      expect(await axeViolations(dialog)).toEqual([]);
    });
  }
});
// 時間を測るための一時的な行
