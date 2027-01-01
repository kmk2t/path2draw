import type { ShapeUpdate } from "path2draw";
import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { frames, setup } from "../../testing/app-main-mount.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import { eventually } from "../../testing/wait.ts";

const NAMES = [
  "Align left",
  "Align center",
  "Align right",
  "Space evenly across",
  "Align top",
  "Align middle",
  "Align bottom",
  "Space evenly down",
];

const square = (id: string, x: number, y: number, size: number): ShapeUpdate => ({
  id,
  d: `M0 0h${size}v${size}h${-size}Z`,
  style: { strokeStyle: "#1f2328", lineWidth: 4, fillStyle: "#74c0fc" },
  transform: [1, 0, 0, 1, x, y],
});

async function mount(
  [width, height]: readonly [number, number] = [1280, 800],
  options: DrawingAppOptions = {},
) {
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const mounted = setup({ tool: "select", ...options }, width, height);
  const { app, root, canvas } = mounted;
  const { drawing } = app;
  await frames();
  const view = canvas.getBoundingClientRect();
  const from = drawing.pointOf({
    clientX: view.left + view.width / 2 - 100,
    clientY: view.top + view.height / 2 - 60,
  });
  drawing.update([
    square("a", from.x, from.y, 40),
    square("b", from.x + 60, from.y + 50, 50),
    square("c", from.x + 160, from.y + 100, 30),
  ]);
  const bar = root.querySelector(".p2d-selection") as HTMLElement;
  const panel = root.querySelector(".p2d-align-panel") as HTMLElement;
  const inBar = (name: string) =>
    bar.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;
  const way = (name: string) =>
    panel.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;
  const ways = () => [...panel.querySelectorAll("button")];
  const isOpen = () => panel.matches(":popover-open");
  const at = (axis: "x" | "y") =>
    drawing.shapes.map(({ transform }) => {
      const [, , , , x, y] = transform ?? [1, 0, 0, 1, 0, 0];
      return Math.round(axis === "x" ? x - from.x : y - from.y);
    });
  const select = async (...ids: string[]) => {
    drawing.select(ids);
    await frames();
  };
  return { ...mounted, drawing, bar, panel, inBar, way, ways, isOpen, at, select };
}

describe("Align in the bar", () => {
  it("lines up the selected shapes in two presses, stays open for the next, and each is one undo step", async () => {
    const { drawing, inBar, way, isOpen, at, select } = await mount();
    await select("a", "b", "c");
    const before = drawing.shapes;
    await userEvent.click(inBar("Align"));
    await eventually(() => expect(isOpen()).toBe(true));
    await userEvent.click(way("Align left"));
    expect(at("x")).toEqual([0, 0, 0]);
    expect(isOpen()).toBe(true);
    await userEvent.click(way("Space evenly down"));
    expect(at("y")).toEqual([0, 45, 100]);
    expect([...drawing.selection.ids].sort()).toEqual(["a", "b", "c"]);
    drawing.undo();
    expect(at("y")).toEqual([0, 50, 100]);
    drawing.undo();
    expect(drawing.shapes).toEqual(before);
  });

  it("shows which of the eight ways can be used", async () => {
    const { drawing, inBar, ways, way, isOpen, select } = await mount();
    await select("a");
    expect([inBar("Align").hidden, inBar("Align").disabled]).toEqual([false, true]);
    await select("a", "b");
    inBar("Align").click();
    await eventually(() => expect(isOpen()).toBe(true));
    expect(ways().map((button) => button.ariaLabel)).toEqual(NAMES);
    expect(ways().map((button) => button.title)).toEqual(NAMES);
    const off = () =>
      ways()
        .filter((button) => button.disabled)
        .map((button) => button.ariaLabel);
    expect(off()).toEqual(["Space evenly across", "Space evenly down"]);
    expect(Number(getComputedStyle(way("Space evenly down")).opacity)).toBeLessThan(0.6);
    await select("a", "b", "c");
    expect(off()).toEqual([]);

    const pair = drawing.group(["a", "b"]) as string;
    await select(pair, "c");
    expect(off()).toEqual(["Space evenly across", "Space evenly down"]);
    await select(pair);
    expect([inBar("Align").hidden, inBar("Align").disabled]).toEqual([false, true]);
    expect(isOpen()).toBe(false);
  });

  it("opens, is used and closes with the keyboard", async () => {
    const { bar, inBar, way, isOpen, at, select, drawing } = await mount();
    await select("a", "b", "c");
    inBar("Align").focus();
    await userEvent.keyboard("{Enter}");
    await eventually(() => expect(document.activeElement).toBe(way("Align left")));
    way("Align bottom").focus();
    await userEvent.keyboard("{Enter}");
    expect(at("y")).toEqual([90, 80, 100]);
    expect(document.activeElement).toBe(way("Align bottom"));
    await userEvent.keyboard("{Escape}");
    await eventually(() => expect(isOpen()).toBe(false));
    expect(document.activeElement).toBe(inBar("Align"));
    expect(bar.checkVisibility()).toBe(true);
    expect(drawing.selection.ids).toHaveLength(3);
  });

  it("gives the focus to the canvas when the shapes to line up are gone", async () => {
    const { canvas, drawing, inBar, way, isOpen, select } = await mount();
    await select("a", "b");
    inBar("Align").click();
    await eventually(() => expect(document.activeElement).toBe(way("Align left")));
    drawing.remove(["b"]);
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(canvas);
  });

  it.each([
    ["en", "light", "Align"],
    ["ja", "dark", "整列"],
  ] as const)("fits a phone 320px wide: %s, %s", async (lang, theme, align) => {
    const { root, bar, inBar, panel, ways, isOpen, select, drawing } = await mount([320, 640], {
      lang,
      theme,
    });
    root.style.setProperty("--p2d-target", "44px");
    await select("a", "b", "c");
    const inside = (element: Element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      return left >= 0 && top >= 0 && right <= 320 && bottom <= 640;
    };
    const smallest = (buttons: HTMLElement[]) =>
      Math.min(
        ...buttons.flatMap((button) => {
          const { width, height } = button.getBoundingClientRect();
          return [width, height];
        }),
      );
    const shown = [...bar.querySelectorAll("button")].filter((button) => !button.hidden);
    expect(shown.every(inside)).toBe(true);
    expect(smallest(shown)).toBeGreaterThan(43.9);
    inBar(align).click();
    await eventually(() => expect(isOpen()).toBe(true));
    expect(ways().every(inside)).toBe(true);
    expect(smallest(ways())).toBeGreaterThan(43.9);
    const { left, right, top, bottom } = panel.getBoundingClientRect();
    const besides = bar.getBoundingClientRect();
    expect(bottom <= besides.top || top >= besides.bottom, "beside the bar").toBe(true);
    expect(right - left).toBeLessThan(320);
    expect(await axeViolations(root)).toEqual([]);
    ways()[0]?.click();
    expect(new Set(drawing.shapes.map(({ transform }) => transform?.[4])).size).toBe(1);
  });
});
// 時間を測るための一時的な行
