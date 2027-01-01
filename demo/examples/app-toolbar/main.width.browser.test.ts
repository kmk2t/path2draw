import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { inApp, LINE, lastStyle, stroke } from "../../testing/app-toolbar-app.ts";
import { addShape, shapeOf } from "../../testing/shapes.ts";
import { axeViolations } from "../../testing/ui.ts";

const BLUE = "#1c7ed6";

function setup(options: DrawingAppOptions = {}) {
  const made = inApp({ paintPopover: false, ...options });
  const widths = made.root.querySelector<HTMLElement>(".p2d-widths")!;
  const slider = () => widths.querySelector<HTMLInputElement>("input[type=range]")!;
  const sample = () => widths.querySelector<HTMLElement>(".p2d-width-sample")!;
  const number = () => widths.querySelector<HTMLOutputElement>(".p2d-width-value")!;
  const dot = (name: string) =>
    widths.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
  const face = (radio: HTMLInputElement) =>
    radio.parentElement!.querySelector<HTMLElement>(".p2d-chip-face")!;
  const checked = () =>
    [...widths.querySelectorAll<HTMLInputElement>("input[type=radio]")]
      .filter((r) => r.checked)
      .map((r) => r.getAttribute("aria-label"));
  const slide = (value: number, type: "input" | "change" = "input") => {
    slider().value = String(value);
    slider().dispatchEvent(new Event(type, { bubbles: true }));
  };
  const shape = (d: string, style: Record<string, unknown>) => addShape(made.app.drawing, d, style);
  return { ...made, widths, slider, sample, number, dot, face, checked, slide, shape };
}

describe("the slider of the line widths", () => {
  it("is under the widths: a range from 1 to 40 in steps of 1, named Custom width, at the width in use, with a line and a number beside it", async () => {
    const { widths, slider, sample, number, container } = setup();
    expect(widths.lastElementChild?.className).toBe("p2d-width-custom");
    expect([slider().min, slider().max, slider().step, slider().value]).toEqual([
      "1",
      "40",
      "1",
      "5",
    ]);
    expect(slider().getAttribute("aria-label")).toBe("Width");
    expect(slider().title).toBe("Width");
    expect(number().textContent).toBe("5");
    expect(sample().getBoundingClientRect().height).toBeCloseTo(5, 0);
    expect(getComputedStyle(sample()).backgroundColor).toBe(getComputedStyle(number()).color);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("goes up to twice the widest of the widths when that is more than 40", () => {
    expect(setup({ lineWidths: [10, 30] }).slider().max).toBe("60");
    expect(setup({ lineWidths: [1, 2] }).slider().max).toBe("40");
  });

  it("is left out with customLineWidth: false", () => {
    expect(setup({ customLineWidth: false }).widths.querySelector("input[type=range]")).toBeNull();
  });

  it("gives the next line any width while it moves, and marks none of the widths then", async () => {
    const { app, canvas, slider, sample, number, checked, slide } = setup();
    expect(checked()).toEqual(["Medium"]);

    slide(17);

    expect(app.drawing.lineWidth).toBe(17);
    expect(checked()).toEqual([]);
    expect(number().textContent).toBe("17");
    expect(sample().getBoundingClientRect().height).toBeCloseTo(17, 0);
    await stroke(canvas, LINE);
    expect(lastStyle(app)).toMatchObject({ lineWidth: 17 });

    slide(12);
    expect(checked()).toEqual(["Thick"]);
    expect(slider().value).toBe("12");
  });

  it("follows the width that is pressed and the width of a selected shape", async () => {
    const { app, face, dot, slider, number, shape } = setup({ tool: "move" });
    await userEvent.click(face(dot("Thick")));
    expect([slider().value, number().textContent]).toEqual(["12", "12"]);

    const selected = shape("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 2.5 });
    app.drawing.select([selected]);
    expect(number().textContent).toBe("2.5");
    app.drawing.select([]);
    expect([slider().value, number().textContent]).toEqual(["12", "12"]);
  });

  it("changes a selected shape once, when it is let go: one step of Undo, and the width of the next line stays", () => {
    const { app, number, slide, shape } = setup({ tool: "move" });
    const selected = shape("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 2 });
    app.drawing.select([selected]);

    slide(9);
    slide(20);
    slide(31);
    expect(number().textContent).toBe("31");
    expect(shapeOf(app.drawing, selected)?.style.lineWidth).toBe(2);
    slide(31, "change");

    expect(shapeOf(app.drawing, selected)?.style.lineWidth).toBe(31);
    expect(app.drawing.lineWidth).toBe(5);
    app.drawing.undo();
    expect(shapeOf(app.drawing, selected)?.style.lineWidth).toBe(2);
  });

  it("moves with the arrow keys", async () => {
    const { app, slider } = setup();
    slider().focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(app.drawing.lineWidth).toBe(7);
    await userEvent.keyboard("{Home}");
    expect(app.drawing.lineWidth).toBe(1);
  });

  it("is off with the widths while the app is disabled", () => {
    const { app, slider } = setup();
    app.disabled = true;
    expect(slider().matches(":disabled")).toBe(true);
  });
});

describe("the dots of the line widths", () => {
  it("is disabled while the app is", () => {
    const { app, widths, dot } = setup();
    app.disabled = true;
    expect(widths.matches(":disabled")).toBe(true);
    expect(dot("Thin").matches(":disabled")).toBe(true);
    app.disabled = false;
    expect(dot("Thin").matches(":disabled")).toBe(false);
  });

  it("is a group named Width with one dot for each width, the middle one checked", () => {
    const { widths, dot, checked } = setup();
    expect(widths.querySelector("legend")?.textContent).toBe("Width");
    expect(
      [...widths.querySelectorAll("input[type=radio]")].map((r) => r.getAttribute("aria-label")),
    ).toEqual(["Thin", "Medium", "Thick"]);
    expect(dot("Thick").value).toBe("12");
    expect(checked()).toEqual(["Medium"]);
  });

  it("draws a line as thick as each width, and never thicker than 40% of a button", () => {
    const { dot, face } = setup({ lineWidths: [2, 5, 12, 40] });
    const line = (name: string) => getComputedStyle(face(dot(name)), "::before");
    const thickness = (name: string) => Number.parseFloat(line(name).height);
    const target = Number.parseFloat(getComputedStyle(face(dot("2"))).height);
    expect(thickness("2")).toBeCloseTo(2);
    expect(thickness("5")).toBeCloseTo(5);
    expect(thickness("12")).toBeCloseTo(12);
    expect(thickness("40")).toBeCloseTo(target * 0.4, 1);
    expect(Number.parseFloat(line("40").width)).toBeGreaterThan(thickness("40"));
  });

  it("makes the next line the width that is pressed", async () => {
    const { app, canvas, dot, face, checked } = setup();

    await userEvent.click(face(dot("Thick")));

    expect(app.drawing.lineWidth).toBe(12);
    expect(checked()).toEqual(["Thick"]);
    await stroke(canvas, LINE);
    expect(lastStyle(app)).toMatchObject({ lineWidth: 12 });
  });

  it("restyles only the selected shape, also with the width that is already current", async () => {
    const { app, dot, face, shape } = setup({ tool: "move", lineWidth: 5 });
    const other = shape("M10 10L50 50", { strokeStyle: BLUE, lineWidth: 2 });
    const selected = shape("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 2 });
    app.drawing.select([selected]);

    await userEvent.click(face(dot("Medium")));

    expect(shapeOf(app.drawing, selected)?.style.lineWidth).toBe(5);
    expect(shapeOf(app.drawing, other)?.style.lineWidth).toBe(2);
    expect(app.drawing.lineWidth).toBe(5);
    await userEvent.click(face(dot("Thick")));
    expect(shapeOf(app.drawing, selected)?.style.lineWidth).toBe(12);
    expect(app.drawing.lineWidth).toBe(5);
  });

  it("marks the width of the selected shape, and the width of the next shape when none is selected", () => {
    const { app, checked, shape } = setup({ tool: "move", lineWidth: 5 });
    const thin = shape("M10 10L50 50", { strokeStyle: BLUE, lineWidth: 2 });
    const odd = shape("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 7 });
    expect(checked()).toEqual(["Medium"]);

    app.drawing.select([thin]);
    expect(checked()).toEqual(["Thin"]);
    app.drawing.select([odd]);
    expect(checked()).toEqual([]);
    app.drawing.select([]);
    expect(checked()).toEqual(["Medium"]);
    expect(app.drawing.lineWidth).toBe(5);
  });

  it("switches back to the pen when a width is pressed with a tool that does not paint", async () => {
    const { app, dot, face } = setup({ tool: "eraser" });
    await userEvent.click(face(dot("Thin")));
    expect(app.tool).toBe("pen");
    expect(app.drawing.lineWidth).toBe(2);
  });

  it("uses the words of lang", () => {
    const { widths } = setup({ lang: "ja" });
    expect(widths.querySelector("legend")?.textContent).toBe("太さ");
    expect(
      [...widths.querySelectorAll("input[type=radio]")].map((r) => r.getAttribute("aria-label")),
    ).toEqual(["細い", "ふつう", "太い"]);
  });
});
// 時間を測るための一時的な行
