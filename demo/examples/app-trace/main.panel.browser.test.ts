import type { DrawingData } from "path2draw";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  type ConvertApp,
  convertApp,
  imageData,
  inDifferentColors,
  stripesTracer,
  tracer,
} from "../../testing/convert-mount.ts";
import { open } from "../../testing/open-in-dialog-helpers.ts";
import { paperBox } from "../../testing/paper.ts";
import { axeViolations } from "../../testing/ui.ts";
import { eventually, laidOut, until } from "../../testing/wait.ts";

const SIZES = [
  ["a PC", 1280, 800, "32px"],
  ["a phone", 390, 844, "44px"],
  ["a narrow phone", 320, 640, "44px"],
  ["a phone held sideways", 844, 390, "44px"],
  ["a small phone held sideways", 568, 320, "44px"],
  ["a small dialog", 400, 480, "32px"],
] as const;
const PAPER = { width: 800, height: 600 };

const overlap = (a: DOMRect, b: DOMRect) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

const controls = ({ root }: ConvertApp) =>
  root.querySelector(".p2d-app-controls")!.getBoundingClientRect();

const targets = ({ panel }: ConvertApp) =>
  [...panel.querySelectorAll<HTMLElement>("input:not([type=radio]), button, .p2d-seg-face")].filter(
    (part) => part.checkVisibility(),
  );

function expectAllInside(mounted: ConvertApp) {
  const app = mounted.root.getBoundingClientRect();
  const box = controls(mounted);
  const parts = [
    ...mounted.panel.querySelectorAll<HTMLElement>(
      "input:not([type=color]), button, .p2d-seg-face, [role=group], .p2d-convert-title",
    ),
  ]
    .filter((part) => part.checkVisibility())
    .map((part) => part.getBoundingClientRect());
  for (const at of [box, ...parts]) {
    expect(at.width * at.height).toBeGreaterThan(0);
    expect(at.left).toBeGreaterThanOrEqual(app.left - 0.5);
    expect(at.top).toBeGreaterThanOrEqual(Math.max(app.top, box.top) - 0.5);
    expect(at.right).toBeLessThanOrEqual(app.right + 0.5);
    expect(at.bottom).toBeLessThanOrEqual(Math.min(app.bottom, box.bottom) + 0.5);
  }
  const { panel } = mounted;
  expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
}

describe("the place of the panel", () => {
  for (const [name, width, height, target] of SIZES) {
    it.each(["en", "ja"] as const)(
      `holds each method and 16 colors beside the paper, on ${name} (%s)`,
      async (lang) => {
        const { trace } = tracer(({ method }) =>
          method === "cutout" ? [imageData("cut")] : inDifferentColors(16),
        );
        const mounted = await convertApp({ ...PAPER, lang, trace }, { width, height });
        const { root, canvas, barButton, isReady, pickMethod } = mounted;
        root.style.setProperty("--p2d-target", target);
        await laidOut();
        barButton(lang === "ja" ? "図形に変換" : undefined)?.click();
        await until(isReady);
        for (const method of ["lineart", "photo", "cutout"]) {
          if (method !== "lineart") await pickMethod(method);
          await laidOut();
          await eventually(() =>
            expect(overlap(controls(mounted), paperBox(canvas)), method).toBe(false),
          );
          expectAllInside(mounted);
          for (const part of targets(mounted)) {
            const { width, height } = part.getBoundingClientRect();
            expect(Math.min(width, height), part.outerHTML).toBeGreaterThanOrEqual(
              Number.parseInt(target, 10),
            );
          }
        }
      },
    );

    it(`is where the tools were, beside the paper, on ${name}`, async () => {
      const mounted = await convertApp(PAPER, { width, height });
      const { root, canvas, open, cancel } = mounted;
      const tools = root.querySelector(".p2d-app-tools") as HTMLElement;
      const paper = paperBox(canvas);
      await open();
      await laidOut();
      expect(tools.checkVisibility()).toBe(false);
      expect(overlap(controls(mounted), paperBox(canvas))).toBe(false);
      expectAllInside(mounted);
      cancel.click();
      await laidOut();
      await eventually(() => {
        expect(tools.checkVisibility()).toBe(true);
        expect(paperBox(canvas).width).toBeCloseTo(paper.width, 0);
      });
    });

    it(`does not hide an image low on a canvas without edges, on ${name}`, async () => {
      const mounted = await convertApp({}, { width, height });
      const { drawing, open, screen, cancel, root } = mounted;
      const tools = controls(mounted);
      const under = drawing.pointOf({
        clientX: tools.left + tools.width / 2,
        clientY: tools.top + tools.height / 2,
      });
      drawing.update([{ id: "picture", transform: [1, 0, 0, 1, under.x - 100, under.y - 50] }]);
      await open();
      await laidOut();
      const from = screen(...at(drawing, 0, 0));
      const to = screen(...at(drawing, 200, 100));
      const image = new DOMRect(from.x, from.y, to.x - from.x, to.y - from.y);
      expect(overlap(image, controls(mounted))).toBe(false);
      const app = root.getBoundingClientRect();
      expect(image.left).toBeGreaterThanOrEqual(app.left);
      expect(image.bottom).toBeLessThanOrEqual(app.bottom);
      expect(image.right).toBeLessThanOrEqual(app.right);
      expectAllInside(mounted);
      const zoom = drawing.view.zoom;
      cancel.click();
      await laidOut();
      expect(drawing.view.zoom).toBe(zoom);
    });
  }

  it("keeps all of a large image in sight where the panel is wider than the tools", async () => {
    const mounted = await convertApp({}, { width: 844, height: 390 });
    const { drawing, open, screen, root } = mounted;
    drawing.update([{ id: "picture", transform: [2.5, 0, 0, 2.5, 100, 20] }]);
    await open();
    await laidOut();
    const [from, to] = [screen(...at(drawing, 0, 0)), screen(...at(drawing, 200, 100))];
    const image = new DOMRect(from.x, from.y, to.x - from.x, to.y - from.y);
    expect(overlap(image, controls(mounted))).toBe(false);
    const top = root.querySelector(".p2d-app-top")?.getBoundingClientRect();
    expect(image.right).toBeLessThanOrEqual(top?.left ?? 0);
  });

  it("leaves the view alone where the image is in sight", async () => {
    const { drawing, canvas, open } = await convertApp({});
    const corner = () => drawing.pointOf({ clientX: 0, clientY: 0 });
    const before = corner();
    await open();
    await laidOut();
    expect(corner()).toEqual(before);
    expect(canvas.isConnected).toBe(true);
  });

  it("has targets of 44px for a finger, also in Japanese", async () => {
    for (const lang of ["en", "ja"] as const) {
      const mounted = await convertApp({ lang }, { width: 320, height: 640 });
      const { bar, root, app, container } = mounted;
      root.style.setProperty("--p2d-target", "44px");
      await laidOut();
      const buttons = [...bar.querySelectorAll("button")].filter((b) => b.checkVisibility());
      expect(buttons).toHaveLength(7);
      expect(
        new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().top))).size,
      ).toBeLessThanOrEqual(2);
      buttons[0]?.click();
      await until(mounted.isReady);
      await laidOut();
      for (const part of targets(mounted)) {
        const { width, height } = part.getBoundingClientRect();
        expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
      }
      expectAllInside(mounted);
      app.destroy();
      container.remove();
    }
  });
});

const at = (drawing: ConvertApp["drawing"], x: number, y: number): [number, number] => {
  const [a, b, c, d, e, f] = (drawing.shapes[0]?.transform ?? [1, 0, 0, 1, 0, 0]) as number[] as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return [a * x + c * y + e, b * x + d * y + f];
};

describe("the keyboard and screen readers", () => {
  it("go from the selected image to the group and move it, without a pointer", async () => {
    const mounted = await convertApp({});
    const { drawing, canvas, barButton, colors, detail, cancel, convert, isReady, isOpen } =
      mounted;
    const lineart = mounted.methodNamed("lineart");
    barButton()?.focus();
    await userEvent.keyboard("{Enter}");
    expect(isOpen()).toBe(true);
    expect(document.activeElement).toBe(lineart);
    await until(isReady);
    await userEvent.keyboard("{Tab}{ArrowLeft}");
    expect(colors.value).toBe("5");
    await until(isReady);
    for (const next of [...mounted.swatches(), detail, cancel, convert, lineart]) {
      await userEvent.keyboard("{Tab}");
      expect(document.activeElement).toBe(next);
    }
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    expect(document.activeElement).toBe(convert);
    await until(isReady);
    await userEvent.keyboard("{Enter}");
    expect(isOpen()).toBe(false);
    expect(drawing.shapes).toHaveLength(5);
    expect(document.activeElement).toBe(canvas);
    const left = drawing.selection.bounds?.left as number;
    await userEvent.keyboard("{ArrowRight}");
    expect(drawing.selection.bounds?.left).toBeGreaterThan(left);
  });

  it("give the focus back to the button after Cancel, with Enter on it and with Escape", async () => {
    const { barButton, cancel, open, press, isOpen, drawing, root } = await convertApp({
      shortcuts: false,
    });
    for (const [target, name] of [
      [cancel, "Enter"],
      [root, "Escape"],
    ] as const) {
      await open();
      target.focus();
      press({ key: name });
      expect(isOpen()).toBe(false);
      expect(document.activeElement).toBe(barButton());
    }
    expect(drawing.shapes[0]?.image).toBeDefined();
  });

  it("do not convert with the Enter that opened the panel, held down", async () => {
    const { open, press, isOpen, colors } = await convertApp();
    await open();
    press({ key: "Enter", repeat: true }, colors);
    expect(isOpen()).toBe(true);
  });

  it("has no row of found colors until some are found", async () => {
    let finish = () => {};
    const slow = tracer(
      ({ colors = 2 }) =>
        new Promise((done) => {
          finish = () => done(inDifferentColors(colors));
        }),
    );
    const { panel, barButton, isReady } = await convertApp({ trace: slow.trace });
    barButton()?.click();
    await until(() => panel.checkVisibility() && slow.calls.length > 0);
    const row = panel
      .querySelector(".p2d-convert-colors")
      ?.closest<HTMLElement>(".p2d-convert-row");
    expect(row?.hidden).toBe(true);
    finish();
    await until(isReady);
    expect(row?.hidden).toBe(false);
    expect(row?.querySelectorAll("input[type=color]").length).toBeGreaterThan(0);
  });

  it("have a dialog with names and values", async () => {
    const { panel, open, colors, detail, slide } = await convertApp();
    expect(panel.checkVisibility()).toBe(false);
    await open();
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.getAttribute("aria-modal")).toBe("true");
    await expect.element(page.getByRole("dialog", { name: "Convert to shapes" })).toBeVisible();
    await expect.element(page.getByRole("radiogroup", { name: "Method" })).toBeVisible();
    await expect.element(page.getByRole("radio", { name: "Line art" })).toBeChecked();
    await expect.element(page.getByRole("group", { name: "Color" })).toBeVisible();
    await expect.element(page.getByRole("slider", { name: "Colors" })).toBeVisible();
    await expect.element(page.getByRole("slider", { name: "Detail" })).toBeVisible();
    expect(colors.getAttribute("aria-valuetext")).toBe("6 colors");
    expect(detail.getAttribute("aria-valuetext")).toBe("50%");
    slide(colors, 5);
    slide(detail, 70);
    expect(colors.getAttribute("aria-valuetext")).toBe("5 colors");
    expect(detail.getAttribute("aria-valuetext")).toBe("70%");
  });

  it.each(["light", "dark"] as const)("pass axe with the panel open (%s)", async (theme) => {
    const { open, container } = await convertApp({ theme });
    await open();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("leave a dialog around the app open on Escape", async () => {
    const { id, ...picture } = imageData("picture", { transform: [4, 0, 0, 4, 0, 100] });
    const { dialog } = await open({
      trace: stripesTracer().trace,
      tool: "select",
      data: {
        schema: 2,
        ...PAPER,
        shapes: { [id]: { type: "path", id, ...picture } },
      } as DrawingData,
    });
    await userEvent.click(dialog.querySelector(".p2d-app-canvas") as HTMLElement);
    dialog.querySelector<HTMLButtonElement>('button[aria-label="Convert to shapes"]')?.click();
    await until(() => dialog.querySelector(".p2d-convert")?.checkVisibility() === true);
    const panel = dialog.querySelector(".p2d-convert") as HTMLElement;
    await userEvent.keyboard("{Escape}");
    expect(panel.checkVisibility()).toBe(false);
    expect(dialog.open).toBe(true);
  });
});
// 時間を測るための一時的な行
