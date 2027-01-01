import type { ShapeData, ShapeDraft } from "path2draw";
import { traceImage } from "path2draw/trace";
import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { frames } from "../../testing/app-main-mount.ts";
import {
  convertApp,
  imageData,
  inDifferentColors,
  rgb,
  STRIPES,
  stripes,
  stripesTracer,
  tracer,
} from "../../testing/convert-mount.ts";
import { drawnOnce } from "../../testing/traced.ts";
import { axeViolations } from "../../testing/ui.ts";
import { until } from "../../testing/wait.ts";
import { photoOfCrayons } from "../trace/samples.ts";

const CRAYONS = 900;
const SHOWN = 450;
const AT = { x: 100, y: 60 };

const tracesOfCrayons = new Map<string, Promise<ShapeDraft[]>>();

const traceCrayonsOnce: typeof traceImage = (image, { signal: _, ...options } = {}) => {
  const key = JSON.stringify(options);
  const shapes = tracesOfCrayons.get(key) ?? traceImage(image, options);
  tracesOfCrayons.set(key, shapes);
  return shapes;
};

const photoOfCrayonsInTheApp = (trace: DrawingAppOptions["trace"] = traceCrayonsOnce) =>
  convertApp(
    { trace },
    {
      image: imageData("picture", {
        d: `M0 0H${SHOWN}V${SHOWN}H0Z`,
        image: {
          src: drawnOnce(photoOfCrayons).toDataURL("image/png"),
          width: SHOWN,
          height: SHOWN,
        },
        transform: [1, 0, 0, 1, AT.x, AT.y],
      }),
    },
  );

const colorOf = ({ style }: ShapeData) => style.fillStyle ?? style.strokeStyle;
const groupsOf = (shapes: readonly ShapeData[]) =>
  new Set(shapes.map((shape) => shape.groups?.join()));

const isOnTheDesk = ({ x, y }: DOMPoint) => {
  const [inPhotoX, inPhotoY] = [((x - AT.x) / SHOWN) * CRAYONS, ((y - AT.y) / SHOWN) * CRAYONS];
  return inPhotoX < 25 || inPhotoX > 880 || inPhotoY > 890;
};

describe("the methods, with a photo of a drawing in crayons", () => {
  it("make line art when nothing is touched, and one Undo brings the image back", async () => {
    const { drawing, open, convert, methodNamed, colors, detail, swatches } =
      await photoOfCrayonsInTheApp(true);
    const before = drawing.toJSON();
    await open();
    expect(methodNamed("lineart").checked).toBe(true);
    expect([colors.value, detail.value]).toEqual(["6", "50"]);
    expect(swatches()).toHaveLength(3);
    convert.click();
    const { shapes } = drawing;
    expect(new Set(shapes.map(colorOf)).size).toBe(3);
    expect(groupsOf(shapes).size).toBe(2);
    expect(drawing.selection.ids).toEqual(shapes.map(({ id }) => id));
    const { left, top, right, bottom } = drawing.selection.bounds as DOMRectReadOnly;
    for (const corner of [new DOMPoint(left, top), new DOMPoint(right, bottom)]) {
      expect(isOnTheDesk(corner), JSON.stringify(corner)).toBe(false);
    }
    drawing.undo();
    expect(drawing.toJSON()).toEqual(before);
  });

  it("cut the drawings out as images, without the rows that do not apply", async () => {
    const { drawing, open, convert, pickMethod, colors, detail, swatches, status, colorAt } =
      await photoOfCrayonsInTheApp();
    await open();
    const rows = () => [colors.checkVisibility(), swatches().length > 0, detail.checkVisibility()];
    expect(rows()).toEqual([true, true, true]);
    await pickMethod("cutout");
    expect(rows()).toEqual([false, false, false]);
    expect(status()).toBe("Images: 2");
    await until(() => colorAt(AT.x + 5, AT.y + 200) === "255,255,255");
    const isBlueInTheCircle = (across: number) => {
      const at = [AT.x + across * SHOWN, AT.y + 0.52 * SHOWN] as const;
      const [red = 0, , blue = 0] = colorAt(...at)
        .split(",")
        .map(Number);
      return blue > red + 60;
    };
    await until(() => [0.36, 0.4, 0.44, 0.56, 0.6, 0.64].some(isBlueInTheCircle));

    await pickMethod("lineart");
    expect(rows()).toEqual([true, true, true]);
    expect(status()).toMatch(/^Shapes: \d+$/);

    await pickMethod("cutout");
    convert.click();
    expect(drawing.shapes).toHaveLength(2);
    expect(drawing.shapes.every((shape) => shape.image)).toBe(true);
    const { width } = drawing.selection.bounds as DOMRectReadOnly;
    expect(width).toBeGreaterThan(SHOWN / 2);
    expect(width).toBeLessThan(SHOWN);
  });

  it.each(["lineart", "cutout", "photo"])("pass axe (%s)", async (method) => {
    const { open, container, pickMethod } = await photoOfCrayonsInTheApp();
    await open();
    if (method !== "lineart") await pickMethod(method);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("the number of colors", () => {
  it("is 8 for a photo and 6 for line art until it is moved, and from then on stays", async () => {
    const { trace, calls } = stripesTracer();
    const { open, pickMethod, colors, slide, isReady, cancel } = await convertApp({ trace });
    await open();
    await pickMethod("photo");
    expect(colors.value).toBe("8");
    await pickMethod("cutout");
    await pickMethod("lineart");
    expect(colors.value).toBe("6");
    slide(colors, 4);
    await until(isReady);
    await pickMethod("photo");
    await pickMethod("lineart");
    expect(colors.value).toBe("4");
    expect(calls.map(({ method, colors }) => [method, colors])).toEqual([
      ["lineart", 6],
      ["photo", 8],
      ["cutout", 6],
      ["lineart", 6],
      ["lineart", 4],
      ["photo", 4],
      ["lineart", 4],
    ]);
    cancel.click();
    await open();
    expect(colors.value).toBe("6");
    expect(calls.at(-1)).toMatchObject({ method: "lineart", colors: 6, detail: 0.5 });
  });
});

const NEW_BLUE = "#123456";
const IN_THE_FIRST_STRIPE = [310, 180] as const;

describe("the colors that were found", () => {
  it("change in the preview and in the shapes, without tracing again", async () => {
    const { trace, calls } = stripesTracer();
    const { drawing, open, convert, swatches, changeColor, colorAt } = await convertApp({ trace });
    const before = drawing.toJSON();
    await open();
    expect(new Set(swatches().map(({ value }) => value))).toEqual(new Set(STRIPES));
    expect(swatches().map((swatch) => swatch.getAttribute("aria-label"))).toEqual([
      "Color 1",
      "Color 2",
      "Color 3",
      "Color 4",
    ]);
    const blue = swatches().findIndex(({ value }) => value === STRIPES[0]);
    await changeColor(blue, NEW_BLUE);
    expect(colorAt(...IN_THE_FIRST_STRIPE)).toBe(rgb(NEW_BLUE));
    expect(drawing.toJSON()).toEqual(before);
    convert.click();
    await frames();
    expect(calls).toHaveLength(1);
    expect(colorAt(...IN_THE_FIRST_STRIPE)).toBe(rgb(NEW_BLUE));
    expect(drawing.shapes.map(colorOf)).toEqual([
      NEW_BLUE,
      ...STRIPES.slice(1),
      NEW_BLUE,
      STRIPES[1],
    ]);
    drawing.undo();
    expect(drawing.toJSON()).toEqual(before);
  });

  it("are in the order of the area they cover, lines too, and keep their opacity", async () => {
    const { trace } = tracer(() => [
      { d: "M0 0H10V10H0Z", style: { fillStyle: "#ff0000" } },
      { d: "M0 50H200", style: { strokeStyle: "rgba(0, 0, 255, 0.5)", lineWidth: 40 } },
      { d: "M0 80H100V100H0Z", style: { fillStyle: "#00ff00" } },
    ]);
    const { drawing, open, swatches, changeColor, convert } = await convertApp({ trace });
    await open();
    expect(swatches().map(({ value }) => value)).toEqual(["#0000ff", "#00ff00", "#ff0000"]);
    await changeColor(0, "#ffff00");
    convert.click();
    expect(drawing.shapes[1]?.style.strokeStyle).toBe("rgba(255, 255, 0, 0.5)");
  });

  it("stay changed at another detail, and go back with another method or number", async () => {
    const shade = (detail: number) => (detail > 0.5 ? "#1f81d9" : "#1c7ed6");
    const { trace } = tracer(({ detail = 0.5 }): ShapeDraft[] => [
      { d: "M0 0H200V100H0Z", style: { fillStyle: shade(detail) } },
    ]);
    const { open, slide, detail, colors, isReady, changeColor, swatches, colorAt, pickMethod } =
      await convertApp({ trace });
    await open();
    const shown = () => [swatches()[0]?.value, colorAt(400, 200)];
    await changeColor(0, NEW_BLUE);
    slide(detail, 80);
    await until(isReady);
    await frames();
    expect(shown()).toEqual([NEW_BLUE, rgb(NEW_BLUE)]);

    slide(colors, 5);
    await until(isReady);
    await frames();
    expect(shown()).toEqual([shade(0.8), rgb(shade(0.8))]);

    await changeColor(0, NEW_BLUE);
    await pickMethod("photo");
    expect(shown()).toEqual([shade(0.8), rgb(shade(0.8))]);
  });

  it("are forgotten with Cancel", async () => {
    const { drawing, open, cancel, changeColor, swatches } = await convertApp();
    const before = drawing.toJSON();
    await open();
    const found = swatches().map(({ value }) => value);
    await changeColor(0, NEW_BLUE);
    cancel.click();
    expect(drawing.toJSON()).toEqual(before);
    await open();
    expect(swatches().map(({ value }) => value)).toEqual(found);
  });

  it.each([
    [16, 16],
    [17, 0],
  ])("of %i colors show %i", async (count, shown) => {
    const { trace } = tracer(() => inDifferentColors(count));
    const { open, swatches, panel, convert, drawing } = await convertApp({ trace });
    await open();
    expect(swatches()).toHaveLength(shown);
    expect(panel.querySelector('[role="group"]')?.checkVisibility()).toBe(shown > 0);
    convert.click();
    expect(drawing.shapes).toHaveLength(count);
  });

  it("keep the focus in the panel when the focused one is gone", async () => {
    let count = 4;
    const { trace } = tracer(() => stripes(count, 0.5));
    const { open, swatches, slide, detail, isReady, panel } = await convertApp({ trace });
    await open();
    swatches().at(-1)?.focus();
    count = 2;
    slide(detail, 60);
    await until(isReady);
    expect(document.activeElement).toBe(swatches()[1]);
    expect(panel.contains(document.activeElement)).toBe(true);
  });

  it("scroll in their row alone, to the one with the focus", async () => {
    const { trace } = tracer(() => inDifferentColors(16));
    const { open, swatches, panel, colors } = await convertApp(
      { trace },
      { width: 320, height: 640 },
    );
    await open();
    const row = panel.querySelector('[role="group"]') as HTMLElement;
    expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    colors.focus();
    for (const swatch of swatches()) {
      await userEvent.keyboard("{Tab}");
      expect(document.activeElement).toBe(swatch);
      const [at, sees] = [swatch.getBoundingClientRect(), row.getBoundingClientRect()];
      expect(at.left).toBeGreaterThanOrEqual(sees.left - 0.5);
      expect(at.right).toBeLessThanOrEqual(sees.right + 0.5);
    }
  });
});

describe("the keyboard", () => {
  it("picks a method, the colors and the detail, and converts", async () => {
    const { trace, calls } = stripesTracer();
    const { drawing, barButton, isReady, isOpen, methodNamed, colors, detail, cancel, swatches } =
      await convertApp({ trace });
    barButton()?.focus();
    await userEvent.keyboard("{Enter}");
    await until(isReady);
    expect(document.activeElement).toBe(methodNamed("lineart"));
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(methodNamed("cutout"));
    await until(isReady);
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(cancel);
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await userEvent.keyboard("{ArrowRight}");
    expect(methodNamed("photo").checked).toBe(true);
    await until(isReady);
    await userEvent.keyboard("{Tab}{ArrowLeft}");
    expect([document.activeElement, colors.value]).toEqual([colors, "7"]);
    await until(isReady);
    for (const swatch of swatches()) {
      await userEvent.keyboard("{Tab}");
      expect(document.activeElement).toBe(swatch);
    }
    await userEvent.keyboard("{Tab}{ArrowRight}");
    expect([document.activeElement, detail.value]).toEqual([detail, "60"]);
    await until(isReady);
    await userEvent.keyboard("{Enter}");
    expect(isOpen()).toBe(false);
    expect(calls.at(-1)).toMatchObject({ method: "photo", colors: 7, detail: 0.6 });
    expect(drawing.shapes).toHaveLength(7);
  });
});
// 時間を測るための一時的な行
