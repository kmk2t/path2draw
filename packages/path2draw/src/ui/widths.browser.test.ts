// colocation-ignore: the dots draw their lines and the slider is sized with the app's stylesheet
import "./style.css";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { axeViolations, box, drag, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the widths restyle the shapes of a real drawing, through the editor
import { draw } from "../index.ts";
// colocation-ignore: the widths show and set the width of a real editor
import { createEditor, type EditorOptions } from "./editor.ts";
// colocation-ignore: the editor needs the real tools to switch to the pen and draw the next line
import { allTools } from "./tools.ts";
import { mountWidths } from "./widths.ts";

const BLUE = "#1c7ed6";
const LINE: [number, number][] = [
  [100, 100],
  [200, 150],
  [300, 300],
];

function setup(options: Partial<EditorOptions> = {}) {
  const { canvas, drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools: allTools(), ...options });
  const container = box();
  const widths = mountWidths(container, editor, { custom: true });
  later(() => {
    widths.destroy();
    editor.destroy();
  });
  const slider = widths.element.querySelector<HTMLInputElement>("input[type=range]")!;
  const sample = widths.element.querySelector<HTMLElement>(".p2d-width-sample")!;
  const number = widths.element.querySelector<HTMLOutputElement>(".p2d-width-value")!;
  const checked = () =>
    [...widths.element.querySelectorAll<HTMLInputElement>("input[type=radio]")]
      .filter((r) => r.checked)
      .map((r) => r.getAttribute("aria-label"));
  const slide = (value: number, type: "input" | "change" = "input") => {
    slider.value = String(value);
    slider.dispatchEvent(new Event(type, { bubbles: true }));
  };
  const lastStyle = () => {
    const path = drawing.paths.at(-1);
    return path && drawing.get(path)?.style;
  };
  return { canvas, drawing, editor, widths, slider, sample, number, checked, slide, lastStyle };
}

describe("the slider of the line widths", () => {
  it("is under the widths: a range from 1 to 40 in steps of 1, named Custom width, at the width in use, with a line and a number beside it", async () => {
    const { widths, slider, sample, number } = setup();
    expect(widths.element.lastElementChild?.className).toBe("p2d-width-custom");
    expect([slider.min, slider.max, slider.step, slider.value]).toEqual(["1", "40", "1", "5"]);
    expect(slider.getAttribute("aria-label")).toBe("Custom width");
    expect(slider.title).toBe("Custom width");
    expect(number.textContent).toBe("5");
    expect(sample.getBoundingClientRect().height).toBeCloseTo(5, 0);
    expect(getComputedStyle(sample).backgroundColor).toBe(getComputedStyle(number).color);
    expect(await axeViolations(widths.element)).toEqual([]);
  });

  it("goes up to twice the widest of the widths when that is more than 40", () => {
    expect(setup({ widths: [10, 30] }).slider.max).toBe("60");
    expect(setup({ widths: [1, 2] }).slider.max).toBe("40");
  });

  it("gives the next line any width while it moves, and marks none of the widths then", () => {
    const { canvas, editor, slider, sample, number, checked, slide, lastStyle } = setup();
    expect(checked()).toEqual(["Medium"]);

    slide(17);

    expect(editor.width).toBe(17);
    expect(checked()).toEqual([]);
    expect(number.textContent).toBe("17");
    expect(sample.getBoundingClientRect().height).toBeCloseTo(17, 0);
    drag(canvas, LINE);
    expect(lastStyle()).toMatchObject({ lineWidth: 17 });

    slide(12);
    expect(checked()).toEqual(["Thick"]);
    expect(slider.value).toBe("12");
  });

  it("follows the width that is pressed and the width of a selected shape", async () => {
    const { drawing, widths, slider, number } = setup({ tool: "move" });
    await userEvent.click(
      widths.element.querySelector<HTMLElement>('input[aria-label="Thick"] + .p2d-chip-face')!,
    );
    expect([slider.value, number.textContent]).toEqual(["12", "12"]);

    const shape = drawing.add("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 2.5 });
    drawing.select(shape);
    expect(number.textContent).toBe("2.5");
    drawing.select(null);
    expect([slider.value, number.textContent]).toEqual(["12", "12"]);
  });

  it("changes a selected shape once, when it is let go: one step of Undo, and the width of the next line stays", () => {
    const { drawing, editor, number, slide } = setup({ tool: "move" });
    const shape = drawing.add("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 2 });
    drawing.select(shape);

    slide(9);
    slide(20);
    slide(31);
    expect(number.textContent).toBe("31");
    expect(drawing.get(shape)?.style.lineWidth).toBe(2);
    slide(31, "change");

    expect(drawing.get(shape)?.style.lineWidth).toBe(31);
    expect(editor.width).toBe(5);
    drawing.undo();
    expect(drawing.get(shape)?.style.lineWidth).toBe(2);
  });

  it("moves with the arrow keys", async () => {
    const { editor, slider } = setup();
    slider.focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(editor.width).toBe(7);
    await userEvent.keyboard("{Home}");
    expect(editor.width).toBe(1);
  });

  it("is off with the widths while the editor is disabled", () => {
    const { editor, slider } = setup();
    editor.disabled = true;
    expect(slider.matches(":disabled")).toBe(true);
  });
});

describe("mountWidths", () => {
  function dots(options: Partial<EditorOptions> = {}) {
    const { canvas, drawing } = setupDrawing(draw);
    const editor = createEditor(drawing, { tools: allTools(), ...options });
    const container = box();
    const widths = mountWidths(container, editor);
    later(() => {
      widths.destroy();
      editor.destroy();
    });
    const dot = (name: string) =>
      widths.element.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
    const face = (radio: HTMLInputElement) =>
      radio.parentElement!.querySelector<HTMLElement>(".p2d-chip-face")!;
    const checked = (part: { element: HTMLElement }) =>
      [...part.element.querySelectorAll<HTMLInputElement>("input[type=radio]")]
        .filter((r) => r.checked)
        .map((r) => r.getAttribute("aria-label"));
    const lastStyle = () => {
      const path = drawing.paths.at(-1);
      return path && drawing.get(path)?.style;
    };
    return { canvas, drawing, editor, container, widths, dot, face, checked, lastStyle };
  }

  it("is disabled while the editor is", () => {
    const { editor, widths, dot } = dots();
    editor.disabled = true;
    expect((widths.element as HTMLFieldSetElement).disabled).toBe(true);
    expect(dot("Thin").matches(":disabled")).toBe(true);
    editor.disabled = false;
    expect((widths.element as HTMLFieldSetElement).disabled).toBe(false);
  });

  it("adds a group named Width with one dot for each width of the editor, the middle one checked", () => {
    const { container, widths, dot, checked } = dots();
    expect(widths.element.parentElement).toBe(container);
    expect(widths.element.querySelector("legend")?.textContent).toBe("Width");
    expect(
      [...widths.element.querySelectorAll("input")].map((r) => r.getAttribute("aria-label")),
    ).toEqual(["Thin", "Medium", "Thick"]);
    expect(dot("Thick").value).toBe("12");
    expect(checked(widths)).toEqual(["Medium"]);
  });

  it("draws a line as thick as each width, and never thicker than 40% of a button", () => {
    const { dot, face } = dots({ widths: [2, 5, 12, 40] });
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
    const { canvas, editor, dot, face, checked, widths, lastStyle } = dots();

    await userEvent.click(face(dot("Thick")));

    expect(editor.width).toBe(12);
    expect(checked(widths)).toEqual(["Thick"]);
    drag(canvas, LINE);
    expect(lastStyle()).toMatchObject({ lineWidth: 12 });
  });

  it("restyles only the selected shape, also with the width that is already current", async () => {
    const { drawing, editor, dot, face } = dots({ tool: "move", width: 5 });
    const other = drawing.add("M10 10L50 50", { strokeStyle: BLUE, lineWidth: 2 });
    const shape = drawing.add("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 2 });
    drawing.select(shape);

    await userEvent.click(face(dot("Medium")));

    expect(drawing.get(shape)?.style.lineWidth).toBe(5);
    expect(drawing.get(other)?.style.lineWidth).toBe(2);
    expect(editor.width).toBe(5);
    await userEvent.click(face(dot("Thick")));
    expect(drawing.get(shape)?.style.lineWidth).toBe(12);
    expect(editor.width).toBe(5);
  });

  it("marks the width of the selected shape, and the width of the next shape when none is selected", () => {
    const { drawing, editor, checked, widths } = dots({ tool: "move", width: 5 });
    const thin = drawing.add("M10 10L50 50", { strokeStyle: BLUE, lineWidth: 2 });
    const odd = drawing.add("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 7 });
    expect(checked(widths)).toEqual(["Medium"]);

    drawing.select(thin);
    expect(checked(widths)).toEqual(["Thin"]);
    drawing.select(odd);
    expect(checked(widths)).toEqual([]);
    drawing.select(null);
    expect(checked(widths)).toEqual(["Medium"]);
    expect(editor.width).toBe(5);
  });

  it("switches back to the pen when a width is pressed with a tool that does not paint", async () => {
    const { editor, dot, face } = dots({ tool: "eraser" });
    await userEvent.click(face(dot("Thin")));
    expect(editor.tool).toBe("pen");
    expect(editor.width).toBe(2);
  });

  it("uses the words of the editor", () => {
    const { widths } = dots({ lang: "ja" });
    expect(widths.element.querySelector("legend")?.textContent).toBe("太さ");
    expect(
      [...widths.element.querySelectorAll("input")].map((r) => r.getAttribute("aria-label")),
    ).toEqual(["細い", "ふつう", "太い"]);
  });
});
