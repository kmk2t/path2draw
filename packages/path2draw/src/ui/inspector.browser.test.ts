// colocation-ignore: the fields, the details and the forced colors are laid out with the app's stylesheet
import "./style.css";
import { describe, expect, it, vi } from "vitest";
import { cdp, server, userEvent } from "vitest/browser";
import { axeViolations, box, drag, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the inspector restyles and reshapes a real drawing, also with its pen and edit tools
import { draw, editTool, penTool } from "../index.ts";
// colocation-ignore: the inspector follows the selection, the words and the disabled state of a real editor
import { createEditor, type Editor } from "./editor.ts";
import { makeInspector } from "./inspector.ts";
// colocation-ignore: the box and the points of an edited path are read the way the app reads them
import { detectBoxShape, parsePath } from "./path-geometry.ts";
// colocation-ignore: the editor needs the real tools, and the edit button needs the edit tool
import { allTools, pen } from "./tools.ts";

/**
 * Stands in for the list of shapes, which shows the inspector under it: a `.p2d-root` panel that
 * gives the inspector the name of the selected shape after every change.
 */
function mountPanel(
  container: HTMLElement,
  editor: Editor,
  names: ReadonlyMap<Path2D, string>,
  customColor = true,
) {
  const element = document.createElement("div");
  element.className = "p2d-root";
  container.append(element);
  const inspector = makeInspector(editor, customColor);
  element.append(inspector.element);
  const { drawing } = editor;
  const stop = editor.watch(() => {
    const selected = drawing.selected;
    const name =
      selected && (names.get(selected) ?? `Shape ${drawing.paths.indexOf(selected) + 1}`);
    inspector.update(name || "");
  });
  return {
    element,
    destroy() {
      stop();
      inspector.destroy();
      element.remove();
    },
  };
}

function setup(options: { customColor?: boolean } = {}, labels?: "ja") {
  const { drawing, canvas } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools: allTools(), lang: labels });
  const line = drawing.add("M10 10L100 100", { strokeStyle: "#e03131", lineWidth: 5 });
  const rect = drawing.add("M200 200L300 200L300 300L200 300Z", {
    strokeStyle: "#1c7ed6",
    fillStyle: "#ffd43b",
    lineWidth: 2,
  });
  const container = box();
  container.style.width = "300px";
  container.style.bottom = "0";
  container.style.overflowY = "auto";
  // The rows of the list keep the panel in the tab order while the inspector is disabled; the
  // stand-in has no rows, so the box that scrolls takes the focus itself.
  container.tabIndex = 0;
  const names = new Map([
    [line, "Line"],
    [rect, "Rectangle"],
  ]);
  const panel = mountPanel(container, editor, names, options.customColor);
  later(() => {
    panel.destroy();
    editor.destroy();
  });
  const part = <T extends HTMLElement>(selector: string) =>
    panel.element.querySelector<T>(selector) as T;
  const inspector = () => part<HTMLFieldSetElement>(".p2d-inspector");
  const rows = () => [...inspector().querySelectorAll<HTMLElement>(".p2d-inspector-row")];
  const row = (i: number) => rows()[i] as HTMLElement;
  const swatch = (i: number) => row(i).querySelector<HTMLInputElement>('input[type="color"]')!;
  const text = (i: number) => row(i).querySelector<HTMLInputElement>("input:not([type])")!;
  const noneOf = (i: number) => row(i).querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  const none = () => noneOf(1);
  const opacity = () =>
    part<HTMLInputElement>(".p2d-inspector > .p2d-inspector-row > [type=range]");
  const width = () => part<HTMLInputElement>(".p2d-inspector > .p2d-inspector-row > [type=number]");
  const details = () => part<HTMLDetailsElement>('.p2d-inspector details[data-section="path"]');
  const styleDetails = () =>
    part<HTMLDetailsElement>('.p2d-inspector details[data-section="style"]');
  const geometry = () =>
    part<HTMLDetailsElement>('.p2d-inspector details[data-section="geometry"]');
  const dash = () => styleDetails().querySelector<HTMLSelectElement>("select")!;
  const dashText = () => styleDetails().querySelector<HTMLInputElement>("input:not([type])")!;
  const numberOf = (key: string) =>
    styleDetails().querySelector<HTMLInputElement>(`input[id$="-${key}"]`)!;
  const radio = (key: string, value: string) =>
    styleDetails().querySelector<HTMLInputElement>(
      `[role="radiogroup"][aria-labelledby$="-${key}"] input[value="${value}"]`,
    )!;
  const checkedOf = (key: string) =>
    styleDetails().querySelector<HTMLInputElement>(
      `[role="radiogroup"][aria-labelledby$="-${key}"] input:checked`,
    )?.value;
  const textarea = () => part<HTMLTextAreaElement>(".p2d-inspector textarea");
  const button = (name: string) =>
    [...details().querySelectorAll("button")].find((b) => b.textContent === name)!;
  return {
    drawing,
    canvas,
    editor,
    container,
    panel,
    line,
    rect,
    inspector,
    swatch,
    text,
    none,
    noneOf,
    opacity,
    width,
    details,
    styleDetails,
    geometry,
    dash,
    dashText,
    numberOf,
    radio,
    checkedOf,
    textarea,
    button,
  };
}

const FIELD_CHECK_WAIT = { timeout: 10_000 };
const TYPING_TEST_TIMEOUT_MS = 30_000;

const errorOf = (field: HTMLElement) =>
  document.getElementById(field.getAttribute("aria-describedby") ?? "")?.textContent;

async function typeInto(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  await userEvent.clear(field);
  await userEvent.type(field, text);
}

describe("the inspector under the list of shapes", () => {
  it("shows the selected shape only, titled with its name in the list", () => {
    const { drawing, line, inspector } = setup();
    expect(inspector().hidden).toBe(true);
    drawing.select(line);
    expect(inspector().hidden).toBe(false);
    expect(inspector().querySelector("legend")?.textContent).toBe("Line");
    expect(inspector().checkVisibility()).toBe(true);
    drawing.select(null);
    expect(inspector().checkVisibility()).toBe(false);
  });

  it("shows the line color, the fill, the width and the path data of the shape", () => {
    const { drawing, rect, swatch, text, none, width, textarea } = setup();
    drawing.select(rect);
    expect([swatch(0).value, text(0).value]).toEqual(["#1c7ed6", "#1c7ed6"]);
    expect([none().checked, swatch(1).value, text(1).value]).toEqual([false, "#ffd43b", "#ffd43b"]);
    expect(width().value).toBe("2");
    expect(textarea().value).toBe(drawing.get(rect)?.d);
  });

  it("recolors the line with the swatch, as one undo step", () => {
    const { drawing, line, swatch } = setup();
    drawing.select(line);
    swatch(0).value = "#2f9e44";
    swatch(0).dispatchEvent(new Event("change", { bubbles: true }));
    expect(drawing.get(line)?.style.strokeStyle).toBe("#2f9e44");
    drawing.undo();
    expect(drawing.get(line)?.style.strokeStyle).toBe("#e03131");
    expect(swatch(0).value).toBe("#e03131");
  });

  it("takes any CSS color in the text field on Enter, also one that is not in the palette", async () => {
    const { drawing, line, text, swatch } = setup();
    drawing.select(line);
    await typeInto(text(0), "rgb(10 20 30 / .5){Enter}");
    expect(drawing.get(line)?.style.strokeStyle).toBe("rgb(10 20 30 / .5)");
    expect(swatch(0).value).toBe("#0a141e");
    drawing.undo();
    expect(drawing.get(line)?.style.strokeStyle).toBe("#e03131");
    expect(text(0).value).toBe("#e03131");
  });

  it("writes the color when the field is left", async () => {
    const { drawing, line, text, width } = setup();
    drawing.select(line);
    await typeInto(text(0), "rebeccapurple");
    width().focus();
    expect(drawing.get(line)?.style.strokeStyle).toBe("rebeccapurple");
  });

  it('says "Not a color" for a text that is no color, and leaves the shape as it is', async () => {
    const { drawing, line, text } = setup();
    drawing.select(line);
    const before = drawing.toJSON();
    await typeInto(text(0), "reddish{Enter}");
    expect(text(0).getAttribute("aria-invalid")).toBe("true");
    expect(errorOf(text(0))).toBe("Not a color");
    expect(drawing.toJSON()).toEqual(before);
    await typeInto(text(0), "red{Enter}");
    expect(text(0).hasAttribute("aria-invalid")).toBe(false);
    expect(drawing.get(line)?.style.strokeStyle).toBe("red");
  });

  it("takes the fill away with None, and fills with the line color when None is unchecked", async () => {
    const { drawing, rect, line, none, text } = setup();
    drawing.select(rect);
    await userEvent.click(none());
    expect(drawing.get(rect)?.style).not.toHaveProperty("fillStyle");
    expect(none().checked).toBe(true);
    expect(text(1).value).toBe("");
    drawing.select(line);
    expect(none().checked).toBe(true);
    await userEvent.click(none());
    expect(drawing.get(line)?.style.fillStyle).toBe("#e03131");
  });

  it("takes the line away with None, so that only the fill is left, as one undo step", async () => {
    const { drawing, rect, noneOf, swatch, text, width } = setup();
    drawing.select(rect);
    expect(width().disabled).toBe(false);
    await userEvent.click(noneOf(0));
    expect(drawing.get(rect)?.style).not.toHaveProperty("strokeStyle");
    expect(drawing.get(rect)?.style.fillStyle).toBe("#ffd43b");
    expect(noneOf(0).checked).toBe(true);
    expect(text(0).value).toBe("");
    expect(width().disabled).toBe(true);
    expect(noneOf(1).disabled).toBe(true);
    drawing.undo();
    expect(drawing.get(rect)?.style.strokeStyle).toBe("#1c7ed6");
    expect(noneOf(0).checked).toBe(false);
    expect(width().disabled).toBe(false);
    expect(swatch(0).value).toBe("#1c7ed6");
  });

  it("puts back the color the line had when None is unchecked again", async () => {
    const { drawing, rect, noneOf, text } = setup();
    drawing.select(rect);
    await userEvent.click(noneOf(0));
    await userEvent.click(noneOf(0));
    expect(drawing.get(rect)?.style.strokeStyle).toBe("#1c7ed6");
    expect(text(0).value).toBe("#1c7ed6");
    drawing.undo();
    expect(drawing.get(rect)?.style).not.toHaveProperty("strokeStyle");
  });

  it("does not take the last of the line and the fill away", async () => {
    const { drawing, line, rect, noneOf, text } = setup();
    drawing.select(line);
    expect(noneOf(0).disabled).toBe(true);
    expect(noneOf(0).title).toBe("Keep line or fill");
    expect(noneOf(1).disabled).toBe(false);
    drawing.select(rect);
    await userEvent.click(noneOf(0));
    expect(noneOf(1).disabled).toBe(true);
    expect(noneOf(1).title).toBe("Keep line or fill");
    expect(noneOf(0).disabled).toBe(false);
    drawing.select(line);
    const before = drawing.toJSON();
    await typeInto(text(0), "{Enter}");
    expect(text(0).getAttribute("aria-invalid")).toBe("true");
    expect(errorOf(text(0))).toBe("Keep line or fill");
    expect(drawing.toJSON()).toEqual(before);
  });

  it("takes the line away when its text is emptied and the fill is there", async () => {
    const { drawing, rect, text } = setup();
    drawing.select(rect);
    await typeInto(text(0), "{Enter}");
    expect(drawing.get(rect)?.style).not.toHaveProperty("strokeStyle");
    expect(text(0).hasAttribute("aria-invalid")).toBe(false);
  });

  it("takes a shape with neither line nor fill, and lets either one back", async () => {
    const { drawing, editor, noneOf, width, text } = setup();
    const ghost = drawing.add("M10 10L50 50", {});
    drawing.select(ghost);
    expect([noneOf(0).checked, noneOf(1).checked]).toEqual([true, true]);
    expect([noneOf(0).disabled, noneOf(1).disabled]).toEqual([false, false]);
    expect(width().disabled).toBe(true);
    await userEvent.click(noneOf(1));
    expect(drawing.get(ghost)?.style.fillStyle).toBe(editor.color);
    expect(noneOf(1).disabled).toBe(true);
    expect(text(1).value).toBe(editor.color);
  });

  it("turns the line on again when a color is typed while it is off", async () => {
    const { drawing, rect, noneOf, text } = setup();
    drawing.select(rect);
    await userEvent.click(noneOf(0));
    await typeInto(text(0), "red{Enter}");
    expect(drawing.get(rect)?.style.strokeStyle).toBe("red");
    expect(noneOf(0).checked).toBe(false);
  });

  it("keeps the alpha of a color that is see-through", () => {
    const { drawing, rect, text, swatch } = setup();
    const clear = drawing.add("M0 0L5 0L5 5Z", { fillStyle: "rgba(10, 20, 30, 0.5)" });
    drawing.select(clear);
    expect(text(1).value).toBe("rgba(10, 20, 30, 0.5)");
    expect(swatch(1).value).toBe("#0a141e");
    drawing.select(rect);
    expect(text(1).value).toBe("#ffd43b");
  });

  describe("the details of a color", () => {
    const more = (inspector: HTMLElement, i: number) =>
      inspector.querySelectorAll<HTMLDetailsElement>(".p2d-color-more")[i]!;
    const alphaOf = (m: HTMLElement) => m.querySelector<HTMLInputElement>('input[type="range"]')!;
    const fire = (
      input: HTMLInputElement | HTMLSelectElement,
      value: string,
      ...types: string[]
    ) => {
      input.value = value;
      for (const type of types) input.dispatchEvent(new Event(type, { bubbles: true }));
    };

    it("is a folded details under the text field of the line and of the fill", () => {
      const { drawing, rect, inspector } = setup();
      drawing.select(rect);
      expect(inspector().querySelectorAll(".p2d-color-more")).toHaveLength(2);
      expect(more(inspector(), 0).open).toBe(false);
      expect(more(inspector(), 0).closest(".p2d-color-field")).not.toBeNull();
      expect(alphaOf(more(inspector(), 1)).value).toBe("100");
    });

    it("sets the alpha of the line and of the fill when the slider is let go: rgba(), one undo step each", () => {
      const { drawing, rect, inspector, text, swatch } = setup();
      drawing.select(rect);
      const line = alphaOf(more(inspector(), 0));
      fire(line, "40", "input");
      fire(line, "25", "input");
      expect(drawing.get(rect)?.style.strokeStyle).toBe("#1c7ed6");
      expect(line.getAttribute("aria-valuetext")).toBe("25%");
      line.dispatchEvent(new Event("change", { bubbles: true }));
      expect(drawing.get(rect)?.style.strokeStyle).toBe("rgba(28, 126, 214, 0.25)");
      expect(text(0).value).toBe("rgba(28, 126, 214, 0.25)");
      expect(swatch(0).value).toBe("#1c7ed6");
      fire(alphaOf(more(inspector(), 1)), "0", "input", "change");
      expect(drawing.get(rect)?.style.fillStyle).toBe("rgba(255, 212, 59, 0)");
      drawing.undo();
      expect(drawing.get(rect)?.style.fillStyle).toBe("#ffd43b");
      expect(alphaOf(more(inspector(), 1)).value).toBe("100");
      drawing.undo();
      expect(drawing.get(rect)?.style.strokeStyle).toBe("#1c7ed6");
    });

    it("keeps the alpha when the color input of the field gives a new color", () => {
      const { drawing, rect, swatch } = setup();
      const clear = drawing.add("M0 0L5 0L5 5Z", { fillStyle: "rgba(10, 20, 30, 0.5)" });
      drawing.select(clear);
      fire(swatch(1), "#ff0000", "change");
      expect(drawing.get(clear)?.style.fillStyle).toBe("rgba(255, 0, 0, 0.5)");
      drawing.select(rect);
      fire(swatch(1), "#00ff00", "change");
      expect(drawing.get(rect)?.style.fillStyle).toBe("#00ff00");
    });

    it("takes HEX, RGB and HSL, and says Not a color for a HEX that is none", async () => {
      const { drawing, line, inspector } = setup();
      drawing.select(line);
      const m = more(inspector(), 0);
      const hex = m.querySelector<HTMLInputElement>('input[type="text"]')!;
      const numbers = () => [...m.querySelectorAll<HTMLInputElement>('input[type="number"]')];
      expect(hex.value).toBe("#e03131");
      fire(hex, "hsl(120 100% 25% / 0.5)", "change");
      expect(drawing.get(line)?.style.strokeStyle).toBe("rgba(0, 128, 0, 0.5)");
      const format = m.querySelector<HTMLSelectElement>("select")!;
      fire(format, "rgb", "change");
      expect(numbers().map((n) => n.value)).toEqual(["0", "128", "0"]);
      fire(numbers()[0]!, "255", "input", "change");
      expect(drawing.get(line)?.style.strokeStyle).toBe("rgba(255, 128, 0, 0.5)");
      fire(format, "hsl", "change");
      expect(numbers().map((n) => n.value)).toEqual(["30", "100", "50"]);
      fire(format, "hex", "change");
      fire(hex, "nope", "change");
      expect(hex.getAttribute("aria-invalid")).toBe("true");
      expect(m.querySelector(".p2d-inspector-error")?.textContent).toBe("Not a color");
      expect(drawing.get(line)?.style.strokeStyle).toBe("rgba(255, 128, 0, 0.5)");
      drawing.undo();
      drawing.undo();
      expect(drawing.get(line)?.style.strokeStyle).toBe("#e03131");
    });

    it("lists the recent colors of the editor, and one press puts it on the line", () => {
      const { drawing, editor, line, inspector, text } = setup();
      drawing.select(line);
      editor.setColor("#0ca678");
      editor.setColor("#f783ac");
      const chips = [
        ...more(inspector(), 0).querySelectorAll<HTMLButtonElement>(".p2d-color-chip"),
      ];
      expect(chips.map((c) => c.dataset.color)).toEqual(["#f783ac", "#0ca678"]);
      expect(more(inspector(), 0).querySelector<HTMLElement>(".p2d-color-recent")?.hidden).toBe(
        false,
      );
      chips[1]!.click();
      expect(drawing.get(line)?.style.strokeStyle).toBe("#0ca678");
      expect(text(0).value).toBe("#0ca678");
    });

    it("is left out with customColor: false, and is disabled with the editor", () => {
      const off = setup({ customColor: false });
      off.drawing.select(off.line);
      expect(off.inspector().querySelector(".p2d-color-more")).toBeNull();
      expect(off.swatch(0)).not.toBeNull();

      const on = setup();
      on.drawing.select(on.line);
      on.editor.disabled = true;
      expect(alphaOf(more(on.inspector(), 0)).matches(":disabled")).toBe(true);
    });

    it("has no accessibility problems that axe-core finds, unfolded, light or dark, in English or Japanese", async () => {
      for (const [theme, lang] of [
        ["light", undefined],
        ["dark", "ja"],
      ] as const) {
        const { drawing, line, inspector, panel, text } = setup({}, lang);
        panel.element.dataset.p2dTheme = theme;
        panel.element.style.background = theme === "dark" ? "#15171a" : "#ffffff";
        panel.element.style.color = theme === "dark" ? "#e6e8eb" : "#1f2328";
        drawing.select(line);
        for (const m of inspector().querySelectorAll<HTMLDetailsElement>(".p2d-color-more")) {
          m.open = true;
        }
        expect(await axeViolations(panel.element)).toEqual([]);
        await typeInto(text(0), "nope{Enter}");
        fire(
          more(inspector(), 0).querySelector<HTMLInputElement>('input[type="text"]')!,
          "nope",
          "change",
        );
        expect(await axeViolations(panel.element)).toEqual([]);
      }
    });
  });

  it("changes the opacity with the slider: one undo step, when it is let go", () => {
    const { drawing, rect, opacity, inspector } = setup();
    drawing.select(rect);
    const out = inspector().querySelector(".p2d-inspector-row > output") as HTMLOutputElement;
    expect([opacity().min, opacity().max, opacity().value, out.value]).toEqual([
      "0",
      "100",
      "100",
      "100%",
    ]);
    const before = drawing.toJSON();
    for (const v of ["80", "60", "40"]) {
      opacity().value = v;
      opacity().dispatchEvent(new Event("input", { bubbles: true }));
      expect([out.value, opacity().getAttribute("aria-valuetext")]).toEqual([`${v}%`, `${v}%`]);
    }
    expect(drawing.toJSON()).toEqual(before);
    expect(drawing.canUndo).toBe(true);
    opacity().dispatchEvent(new Event("change", { bubbles: true }));
    expect(drawing.get(rect)?.style.globalAlpha).toBe(0.4);
    drawing.undo();
    expect(drawing.get(rect)?.style.globalAlpha).toBeUndefined();
    expect(opacity().value).toBe("100");
    expect(out.value).toBe("100%");
  });

  it("shows and puts back the opacity of a shape, and leaves 100% as it is", () => {
    const { drawing, rect, opacity } = setup();
    const faint = drawing.add("M0 0L5 0L5 5Z", { strokeStyle: "red", globalAlpha: 0.25 });
    drawing.select(faint);
    expect(opacity().value).toBe("25");
    opacity().value = "100";
    opacity().dispatchEvent(new Event("change", { bubbles: true }));
    expect(drawing.get(faint)?.style).not.toHaveProperty("globalAlpha");
    drawing.select(rect);
    opacity().dispatchEvent(new Event("change", { bubbles: true }));
    expect(drawing.get(rect)?.style).not.toHaveProperty("globalAlpha");
  });

  it("changes the width on Enter, and puts it back when it is not more than 0", async () => {
    const { drawing, line, width } = setup();
    drawing.select(line);
    await typeInto(width(), "9{Enter}");
    expect(drawing.get(line)?.style.lineWidth).toBe(9);
    await typeInto(width(), "0{Enter}");
    expect(drawing.get(line)?.style.lineWidth).toBe(9);
    expect(width().value).toBe("9");
  });

  it("puts the path data in a closed details, in a monospace field of at most 8 lines", () => {
    const { drawing, line, details, textarea } = setup();
    drawing.select(line);
    expect(details().open).toBe(false);
    details().open = true;
    const style = getComputedStyle(textarea());
    expect(style.fontFamily).toMatch(/monospace/);
    const lineHeight = Number.parseFloat(style.lineHeight);
    expect(Number.parseFloat(style.maxHeight)).toBeLessThanOrEqual(lineHeight * 8 + 10);
  });

  it("gives the shape the path data with Apply, as one undo step that keeps its place", async () => {
    const { drawing, line, details, textarea, button } = setup();
    drawing.select(line);
    details().open = true;
    await typeInto(textarea(), "M10 10L200 40");
    await userEvent.click(button("Apply"));
    const next = drawing.paths[0] as Path2D;
    expect(next).not.toBe(line);
    expect(drawing.get(next)?.d).toBe("M10 10L200 40");
    expect(drawing.selected).toBe(next);
    expect(textarea().value).toBe("M10 10L200 40");
    drawing.undo();
    expect(drawing.paths[0]).toBe(line);
    expect(textarea().value).toBe("M10 10L100 100");
  });

  it("applies with Ctrl+Enter and when the field is left", async () => {
    const { drawing, details, textarea, width, line } = setup();
    drawing.select(line);
    details().open = true;
    await typeInto(textarea(), "M0 0L50 50{Control>}{Enter}{/Control}");
    expect(drawing.get(drawing.selected as Path2D)?.d).toBe("M0 0L50 50");
    await typeInto(textarea(), "M5 5L60 60");
    width().focus();
    expect(drawing.get(drawing.selected as Path2D)?.d).toBe("M5 5L60 60");
  });

  it(
    "says where wrong path data goes wrong while typing, and does not change the shape",
    async () => {
      const { drawing, line, details, textarea, button } = setup();
      drawing.select(line);
      details().open = true;
      const before = drawing.toJSON();
      await typeInto(textarea(), "M10 10L20 x");
      await vi.waitFor(
        () => expect(errorOf(textarea())).toBe("At character 11: a number is required"),
        FIELD_CHECK_WAIT,
      );
      expect(textarea().getAttribute("aria-invalid")).toBe("true");
      const message = document.getElementById(textarea().getAttribute("aria-describedby")!)!;
      expect(message.getAttribute("aria-live")).toBe("polite");
      await userEvent.click(button("Apply"));
      expect(drawing.toJSON()).toEqual(before);
      expect(textarea().selectionStart).toBe(10);
      await typeInto(textarea(), "M10 10L20 30");
      await vi.waitFor(
        () => expect(textarea().hasAttribute("aria-invalid")).toBe(false),
        FIELD_CHECK_WAIT,
      );
    },
    TYPING_TEST_TIMEOUT_MS,
  );

  it("puts the path data of the shape back with Revert and with Escape, which goes no further", async () => {
    const { drawing, line, details, textarea, button, container } = setup();
    drawing.select(line);
    details().open = true;
    await typeInto(textarea(), "M1 1L2 x");
    await userEvent.click(button("Revert"));
    expect(textarea().value).toBe("M10 10L100 100");
    expect(textarea().hasAttribute("aria-invalid")).toBe(false);
    expect(drawing.paths[0]).toBe(line);

    const escapes = vi.fn();
    container.addEventListener("keydown", (e) => escapes(e.defaultPrevented));
    await typeInto(textarea(), "M1 1L2 2");
    await userEvent.keyboard("{Escape}");
    expect(textarea().value).toBe("M10 10L100 100");
    expect(escapes).toHaveBeenLastCalledWith(true);
    expect(drawing.selected).toBe(line);
  });

  it("fills the fields again for another shape, and drops what was typed", async () => {
    const { drawing, line, rect, text, textarea, details, inspector } = setup();
    drawing.select(line);
    details().open = true;
    await typeInto(textarea(), "M1 1L2 x");
    drawing.select(rect);
    expect(inspector().querySelector("legend")?.textContent).toBe("Rectangle");
    expect(text(0).value).toBe("#1c7ed6");
    expect(textarea().value).toBe(drawing.get(rect)?.d);
    expect(textarea().hasAttribute("aria-invalid")).toBe(false);
  });

  it("follows a change of the shape from elsewhere", () => {
    const { drawing, editor, line, text, width } = setup();
    drawing.select(line);
    editor.setColor("#f08c00");
    editor.setWidth(12);
    expect(text(0).value).toBe("#f08c00");
    expect(width().value).toBe("12");
  });

  it("is disabled while the editor is", () => {
    const { drawing, editor, line, inspector, textarea } = setup();
    drawing.select(line);
    editor.disabled = true;
    expect(inspector().disabled).toBe(true);
    expect(textarea().matches(":disabled")).toBe(true);
    editor.disabled = false;
    expect(inspector().disabled).toBe(false);
  });

  it("uses the words of the editor", () => {
    const { drawing, line, inspector } = setup({}, "ja");
    drawing.select(line);
    const text = inspector().textContent;
    for (const word of ["線", "塗り", "なし", "太さ", "不透明度", "パスデータ", "反映", "戻す"]) {
      expect(text).toContain(word);
    }
  });

  describe("the style details", () => {
    const opened = () => {
      const t = setup();
      t.drawing.select(t.rect);
      t.styleDetails().open = true;
      return t;
    };

    it("is a closed details without a heading, between the opacity and the path data", () => {
      const { drawing, rect, styleDetails, details } = setup();
      drawing.select(rect);
      expect(styleDetails().open).toBe(false);
      expect(styleDetails().querySelector("summary")?.textContent).toBe("Style details");
      expect(styleDetails().querySelector("summary h1, summary h2, summary h3")).toBeNull();
      expect(styleDetails().compareDocumentPosition(details())).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });

    it("shows the defaults of a shape that sets none of them", () => {
      const { dash, dashText, numberOf, checkedOf } = opened();
      expect([dash().value, dashText().value]).toEqual(["solid", ""]);
      expect(numberOf("lineDashOffset").value).toBe("0");
      expect(numberOf("lineDashOffset").disabled).toBe(true);
      expect(checkedOf("lineCap")).toBe("butt");
      expect(checkedOf("lineJoin")).toBe("miter");
      expect(numberOf("miterLimit").value).toBe("10");
      expect(numberOf("miterLimit").disabled).toBe(false);
      expect(checkedOf("fillRule")).toBe("nonzero");
    });

    it("sets a dash preset in one undo step, and Solid takes the dash and its offset away", async () => {
      const { drawing, rect, dash, dashText, numberOf } = opened();
      for (const [preset, dashes] of [
        ["dashed", [8, 4]],
        ["dotted", [2, 4]],
        ["dashDot", [10, 4, 2, 4]],
      ] as const) {
        await userEvent.selectOptions(dash(), preset);
        expect(drawing.get(rect)?.style.lineDash).toEqual(dashes);
        expect(dashText().value).toBe(dashes.join(", "));
        expect(drawing.toSVG()).toContain(`stroke-dasharray="${dashes.join(" ")}"`);
        drawing.undo();
        expect(drawing.get(rect)?.style).not.toHaveProperty("lineDash");
        expect(dash().value).toBe("solid");
      }
      await userEvent.selectOptions(dash(), "dashed");
      await userEvent.clear(numberOf("lineDashOffset"));
      numberOf("lineDashOffset").value = "3";
      numberOf("lineDashOffset").dispatchEvent(new Event("change"));
      expect(drawing.get(rect)?.style.lineDashOffset).toBe(3);
      await userEvent.selectOptions(dash(), "solid");
      expect(drawing.get(rect)?.style).not.toHaveProperty("lineDash");
      expect(drawing.get(rect)?.style).not.toHaveProperty("lineDashOffset");
      drawing.undo();
      expect(drawing.get(rect)?.style).toMatchObject({ lineDash: [8, 4], lineDashOffset: 3 });
    });

    it("moves the focus to the numbers on Custom, and changes nothing until they are typed", async () => {
      const { drawing, rect, dash, dashText } = opened();
      const before = drawing.toJSON();
      await userEvent.selectOptions(dash(), "custom");
      expect(document.activeElement === dashText() || dashText().matches(":focus")).toBe(true);
      expect(drawing.toJSON()).toEqual(before);
      await typeInto(dashText(), "6 3{Enter}");
      expect(drawing.get(rect)?.style.lineDash).toEqual([6, 3]);
      expect(dash().value).toBe("custom");
      expect(dashText().value).toBe("6, 3");
      drawing.undo();
      expect(drawing.get(rect)?.style).not.toHaveProperty("lineDash");
      await typeInto(dashText(), "2,1, 4{Enter}");
      expect(drawing.get(rect)?.style.lineDash).toEqual([2, 1, 4]);
      await typeInto(dashText(), "{Enter}");
      expect(drawing.get(rect)?.style).not.toHaveProperty("lineDash");
    });

    it("says what is wrong with numbers that are not 0 or more, and leaves the shape as it is", async () => {
      const { drawing, dashText } = opened();
      const before = drawing.toJSON();
      for (const wrong of ["5, -1", "a b", "1 Infinity"]) {
        await typeInto(dashText(), `${wrong}{Enter}`);
        expect(dashText().getAttribute("aria-invalid")).toBe("true");
        expect(errorOf(dashText())).toBe("Enter numbers of 0 or more");
        expect(drawing.toJSON()).toEqual(before);
      }
      await userEvent.keyboard("{Escape}");
      expect(dashText().hasAttribute("aria-invalid")).toBe(false);
      expect(dashText().value).toBe("");
      await typeInto(dashText(), "5{Enter}");
      expect(dashText().hasAttribute("aria-invalid")).toBe(false);
    });

    it("changes the dash offset, which is off while the line is solid, as one undo step", () => {
      const { drawing, rect, numberOf } = opened();
      expect(numberOf("lineDashOffset").disabled).toBe(true);
      drawing.update(rect, { style: { lineDash: [8, 4] } });
      const input = numberOf("lineDashOffset");
      expect(input.disabled).toBe(false);
      input.value = "-2.5";
      input.dispatchEvent(new Event("change"));
      expect(drawing.get(rect)?.style.lineDashOffset).toBe(-2.5);
      drawing.undo();
      expect(drawing.get(rect)?.style).not.toHaveProperty("lineDashOffset");
      expect(input.value).toBe("0");
    });

    it("sets the line cap and the line join, each as one undo step", () => {
      const { drawing, rect, radio, checkedOf } = opened();
      for (const [key, values] of [
        ["lineCap", ["round", "square"]],
        ["lineJoin", ["round", "bevel"]],
      ] as const) {
        for (const value of values) {
          radio(key, value).click();
          expect(drawing.get(rect)?.style[key]).toBe(value);
          expect(checkedOf(key)).toBe(value);
          expect(drawing.toSVG()).toContain(
            `stroke-${key === "lineCap" ? "linecap" : "linejoin"}="${value}"`,
          );
          drawing.undo();
          expect(drawing.get(rect)?.style).not.toHaveProperty(key);
          expect(checkedOf(key)).toBe(key === "lineCap" ? "butt" : "miter");
        }
      }
    });

    it("gives the miter limit only to sharp corners, and puts back a value that is 0 or less", () => {
      const { drawing, rect, numberOf, radio } = opened();
      const input = numberOf("miterLimit");
      input.value = "4";
      input.dispatchEvent(new Event("change"));
      expect(drawing.get(rect)?.style.miterLimit).toBe(4);
      for (const wrong of ["0", "-3", "", "1e999"]) {
        input.value = wrong;
        input.dispatchEvent(new Event("change"));
        expect(input.value).toBe("4");
        expect(drawing.get(rect)?.style.miterLimit).toBe(4);
      }
      drawing.undo();
      expect(drawing.get(rect)?.style).not.toHaveProperty("miterLimit");
      radio("lineJoin", "round").click();
      expect(input.disabled).toBe(true);
      radio("lineJoin", "miter").click();
      expect(input.disabled).toBe(false);
    });

    it("sets the fill rule, which is off for a shape without a fill", () => {
      const { drawing, rect, line, radio, checkedOf } = opened();
      radio("fillRule", "evenodd").click();
      expect(drawing.get(rect)?.style.fillRule).toBe("evenodd");
      expect(drawing.toSVG()).toContain('fill-rule="evenodd"');
      drawing.undo();
      expect(drawing.get(rect)?.style).not.toHaveProperty("fillRule");
      expect(checkedOf("fillRule")).toBe("nonzero");
      drawing.select(line);
      expect(radio("fillRule", "evenodd").disabled).toBe(true);
      expect(radio("fillRule", "nonzero").disabled).toBe(true);
      expect(radio("lineCap", "round").disabled).toBe(false);
    });

    it("turns off everything about the line when there is no line, and the fill rule stays", () => {
      const { drawing, rect, dash, dashText, numberOf, radio } = opened();
      drawing.update(rect, { style: { lineDash: [8, 4], strokeStyle: undefined } });
      expect(dash().disabled).toBe(true);
      expect(dashText().disabled).toBe(true);
      expect(numberOf("lineDashOffset").disabled).toBe(true);
      expect(numberOf("miterLimit").disabled).toBe(true);
      for (const [key, value] of [
        ["lineCap", "round"],
        ["lineJoin", "bevel"],
      ] as const) {
        expect(radio(key, value).disabled).toBe(true);
      }
      expect(radio("fillRule", "evenodd").disabled).toBe(false);
      drawing.update(rect, { style: { strokeStyle: "#1c7ed6" } });
      expect(dash().disabled).toBe(false);
      expect(numberOf("lineDashOffset").disabled).toBe(false);
    });

    it("is disabled with the editor", () => {
      const { editor, styleDetails } = opened();
      editor.disabled = true;
      expect(styleDetails().closest("fieldset")?.disabled).toBe(true);
    });
  });

  describe("position and size", () => {
    const opened = (labels?: "ja") => {
      const t = setup({}, labels);
      const { geometry } = t;
      const field = (key: string) =>
        geometry().querySelector<HTMLInputElement>(`input[id$="-${key}"]`)!;
      const set = (key: string, value: string) => {
        field(key).value = value;
        field(key).dispatchEvent(new Event("change"));
      };
      const lock = () => geometry().querySelector<HTMLButtonElement>(".p2d-lock")!;
      const values = () => ["x", "y", "width", "height"].map((key) => field(key).value);
      const info = () => t.drawing.get(t.drawing.selected as Path2D);
      const box = () => {
        const b = info()?.bounds;
        return b && [b.x, b.y, b.width, b.height];
      };
      const letters = () => info()?.d?.replace(/[^a-z]/gi, "");
      const steps = () => {
        let n = 0;
        while (t.drawing.canUndo) {
          t.drawing.undo();
          n++;
        }
        for (let i = 0; i < n; i++) t.drawing.redo();
        return n;
      };
      t.drawing.select(t.rect);
      geometry().open = true;
      const before = steps();
      return { ...t, field, set, lock, values, info, box, letters, steps, before };
    };

    it("is a closed details between the style details and the path data", () => {
      const { drawing, rect, styleDetails, details, geometry } = setup();
      drawing.select(rect);
      const section = geometry();
      expect(section.open).toBe(false);
      expect(section.querySelector("summary")?.textContent).toBe("Position & size");
      expect(section.querySelector("summary h1, summary h2, summary h3")).toBeNull();
      expect(styleDetails().compareDocumentPosition(section)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(section.compareDocumentPosition(details())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });

    it("shows the box of the shape, and the radius only for a rectangle", () => {
      const { drawing, line, rect, values, field, geometry } = opened();
      expect(values()).toEqual(["200", "200", "100", "100"]);
      expect(field("radius").closest("[hidden]")).toBeNull();
      expect(field("radius").value).toBe("0");
      expect(geometry().querySelector(".p2d-lock")?.getAttribute("aria-pressed")).toBe("true");
      drawing.select(line);
      expect(values()).toEqual(["10", "10", "90", "90"]);
      expect(field("radius").closest("[hidden]")).not.toBeNull();
      drawing.select(rect);
      expect(values()).toEqual(["200", "200", "100", "100"]);
    });

    it("uses the words of the editor", () => {
      const { geometry, lock } = opened("ja");
      expect(geometry().querySelector("summary")?.textContent).toBe("位置とサイズ");
      expect(lock().getAttribute("aria-label")).toBe("縦横比を固定");
      expect(geometry().textContent).toContain("角の丸み");
    });

    it("moves the shape with X and Y: the same Path2D and one undo step each", () => {
      const { drawing, rect, set, box, values, field, info, steps, before } = opened();
      set("x", "250");
      expect(box()).toEqual([250, 200, 100, 100]);
      expect(info()?.transform.e).toBe(50);
      expect(drawing.paths).toContain(rect);
      expect(values()).toEqual(["250", "200", "100", "100"]);
      set("y", "-10.5");
      expect(box()).toEqual([250, -10.5, 100, 100]);
      expect(info()?.d).toBe("M250 -10.5L350 -10.5L350 89.5L250 89.5Z");
      drawing.undo();
      expect(box()).toEqual([250, 200, 100, 100]);
      drawing.undo();
      expect(box()).toEqual([200, 200, 100, 100]);
      expect(steps()).toBe(before);
      set("x", "abc");
      expect(field("x").value).toBe("200");
      set("x", "");
      expect(field("x").value).toBe("200");
      expect(steps()).toBe(before);
    });

    it("keeps the path form and moves a shape that has a transform", () => {
      const { drawing, rect, set, box, info } = opened();
      drawing.update(rect, { transform: { a: 2, d: 2, e: 5, f: 5 } });
      expect(box()).toEqual([405, 405, 200, 200]);
      set("x", "0");
      expect(box()).toEqual([0, 405, 200, 200]);
      expect(info()?.transform.a).toBe(2);
      drawing.undo();
      expect(box()).toEqual([405, 405, 200, 200]);
    });

    it("resizes with W and H in proportion, keeping the line width, as one undo step", () => {
      const { drawing, set, box, values, lock, info, steps, before } = opened();
      expect(lock().getAttribute("aria-pressed")).toBe("true");
      set("width", "200");
      expect(box()).toEqual([200, 200, 200, 200]);
      expect(values()).toEqual(["200", "200", "200", "200"]);
      expect(info()?.style.lineWidth).toBe(2);
      drawing.undo();
      expect(box()).toEqual([200, 200, 100, 100]);
      expect(steps()).toBe(before);
      lock().click();
      expect(lock().getAttribute("aria-pressed")).toBe("false");
      set("height", "40");
      expect(box()).toEqual([200, 200, 100, 40]);
      set("width", "150");
      expect(box()).toEqual([200, 200, 150, 40]);
      lock().click();
      set("height", "80");
      expect(box()).toEqual([200, 200, 300, 80]);
    });

    it("puts back a size under 1 and what is not a number", () => {
      const { set, field, box, steps, before } = opened();
      for (const wrong of ["0", "0.5", "-5", "abc", "", "1e999"]) {
        set("width", wrong);
        expect(field("width").value).toBe("100");
        set("height", wrong);
        expect(field("height").value).toBe("100");
      }
      expect(box()).toEqual([200, 200, 100, 100]);
      expect(steps()).toBe(before);
    });

    it("keeps both sides at 1 or more when the ratio is locked", () => {
      const { drawing, set, box } = opened();
      const wide = drawing.add("M0 0L1000 0L1000 100L0 100Z", { strokeStyle: "#000" });
      drawing.select(wide);
      set("width", "5");
      expect(box()).toEqual([0, 0, 10, 1]);
    });

    it("scales a path that is none of the shapes, and an arc with it", () => {
      const { drawing, set, box } = opened();
      const bow = drawing.add("M100 100C100 50 200 50 200 100", { strokeStyle: "#000" });
      drawing.select(bow);
      const before = box() as number[];
      set("width", String((before[2] as number) * 2));
      const after = box() as number[];
      expect(after[0]).toBeCloseTo(100, 1);
      expect(after[2]).toBeCloseTo((before[2] as number) * 2, 1);
      expect(after[3]).toBeCloseTo((before[3] as number) * 2, 1);
    });

    it("takes the line width of a shape that was scaled, as it is drawn", () => {
      const { drawing, rect, set, box, info } = opened();
      drawing.update(rect, { transform: { a: 2, d: 2 } });
      set("width", "100");
      expect(box()).toEqual([400, 400, 100, 100]);
      expect(info()?.style.lineWidth).toBe(4);
      expect(info()?.transform.a).toBe(1);
    });

    it("leaves out the width of a vertical line and the height of a horizontal line", () => {
      const { drawing, set, field, lock, box, info, values } = opened();
      const vertical = drawing.add("M50 10L50 90", { strokeStyle: "#000" });
      drawing.select(vertical);
      expect(values()).toEqual(["50", "10", "0", "80"]);
      expect(field("width").disabled).toBe(true);
      expect(field("height").disabled).toBe(false);
      expect(lock().disabled).toBe(true);
      set("height", "160");
      expect(box()).toEqual([50, 10, 0, 160]);
      const horizontal = drawing.add("M10 50L90 50", { strokeStyle: "#000" });
      drawing.select(horizontal);
      expect(field("height").disabled).toBe(true);
      expect(field("width").disabled).toBe(false);
      set("width", "40");
      expect(box()).toEqual([10, 50, 40, 0]);
      for (const value of values()) expect(value).not.toContain("NaN");
      expect(info()?.d).not.toContain("NaN");
    });

    it("turns a rectangle into a rounded rectangle and back with the radius", () => {
      const { drawing, set, field, letters, box, info, steps, before } = opened();
      set("radius", "20");
      expect(letters()).toBe("MLALALALAZ");
      expect(field("radius").value).toBe("20");
      expect(box()).toEqual([200, 200, 100, 100]);
      set("radius", "999");
      expect(field("radius").value).toBe("50");
      set("radius", "0");
      expect(letters()).toBe("MLLLZ");
      expect(info()?.d).toBe("M200 200L300 200L300 300L200 300Z");
      drawing.undo();
      expect(field("radius").value).toBe("50");
      drawing.undo();
      expect(field("radius").value).toBe("20");
      drawing.undo();
      expect(letters()).toBe("MLLLZ");
      expect(steps()).toBe(before);
    });

    it("puts back a radius that is below 0 or not a number", () => {
      const { set, field, steps, before } = opened();
      for (const wrong of ["-1", "abc", ""]) {
        set("radius", wrong);
        expect(field("radius").value).toBe("0");
      }
      expect(steps()).toBe(before);
    });

    it("keeps the radius, within half the shorter side, when the size changes", () => {
      const { set, field, lock, box, info, letters } = opened();
      set("radius", "30");
      lock().click();
      set("height", "40");
      expect(letters()).toBe("MLALALALAZ");
      expect(field("radius").value).toBe("20");
      expect(box()).toEqual([200, 200, 100, 40]);
      set("width", "300");
      expect(field("radius").value).toBe("20");
      expect(info()?.d).toContain("A20 20 0 0 1");
    });

    it("keeps an ellipse an ellipse, and has no radius for it", () => {
      const { drawing, set, field, box, letters } = opened();
      const ellipse = drawing.add("M300 150A100 50 0 0 1 100 150A100 50 0 0 1 300 150Z", {
        strokeStyle: "#000",
      });
      drawing.select(ellipse);
      expect(field("radius").closest("[hidden]")).not.toBeNull();
      expect(box()).toEqual([100, 100, 200, 100]);
      set("width", "400");
      expect(box()).toEqual([100, 100, 400, 200]);
      expect(letters()).toBe("MAAZ");
    });

    describe("with editTool", () => {
      const dragCorner = (t: ReturnType<typeof opened>, from: number[], to: number[]) => {
        t.drawing.tool = editTool();
        drag(t.canvas, [from, to] as [number, number][]);
        const path = t.drawing.selected as Path2D;
        const d = t.drawing.get(path)?.d ?? "";
        return detectBoxShape(parsePath(d) ?? []);
      };

      it("still has the 8 handles and the radius handle of a rectangle written here", () => {
        const t = opened();
        t.set("radius", "20");
        t.set("width", "150");
        t.lock().click();
        t.set("height", "100");
        expect(dragCorner(t, [350, 300], [400, 330])).toEqual({
          kind: "roundRect",
          x: 200,
          y: 200,
          width: 200,
          height: 130,
          radius: 20,
        });
        t.drawing.tool = editTool();
        drag(t.canvas, [
          [232, 232],
          [252, 252],
        ]);
        expect(detectBoxShape(parsePath(t.info()?.d ?? "") ?? [])?.radius).toBe(40);
      });

      it("still has the 8 handles of a rectangle and an ellipse after a resize", () => {
        const t = opened();
        t.set("width", "200");
        expect(dragCorner(t, [400, 400], [440, 460])).toMatchObject({
          kind: "rect",
          width: 240,
          height: 260,
        });
        const ellipse = t.drawing.add("M300 150A100 50 0 0 1 100 150A100 50 0 0 1 300 150Z", {
          strokeStyle: "#000",
        });
        t.drawing.select(ellipse);
        t.set("width", "300");
        expect(dragCorner(t, [400, 100], [440, 60])).toMatchObject({
          kind: "ellipse",
          width: 340,
          height: 190,
        });
      });
    });

    it("follows a change of the shape from elsewhere", () => {
      const { drawing, rect, values } = opened();
      drawing.update(rect, { transform: { e: 30, f: 40 } });
      expect(values()).toEqual(["230", "240", "100", "100"]);
      drawing.undo();
      expect(values()).toEqual(["200", "200", "100", "100"]);
    });

    it("is out of the way for a shape without a box, and disabled with the editor", () => {
      const { drawing, editor, geometry, set, rect, box } = opened();
      const empty = drawing.add("M10 10", { strokeStyle: "#000" });
      drawing.select(empty);
      expect(geometry().hidden).toBe(true);
      drawing.select(rect);
      expect(geometry().hidden).toBe(false);
      editor.disabled = true;
      expect(geometry().closest("fieldset")?.disabled).toBe(true);
      set("x", "5");
      expect(box()).toEqual([200, 200, 100, 100]);
    });
  });

  describe("points, closing and the edit tool", () => {
    const WAVE: [number, number][] = Array.from({ length: 31 }, (_, i) => [
      100 + i * 20,
      300 + 80 * Math.sin((100 + i * 20) / 60),
    ]);
    const POLYLINE = "M300 100L400 100L400 200";
    const commandsOf = (d: string | undefined) => d?.match(/[A-Z][^A-Z]*/g) ?? [];
    const changedAt = (before: string | undefined, after: string | undefined) =>
      commandsOf(after).flatMap((c, i) => (c === commandsOf(before)[i] ? [] : [i]));
    const savedD = (drawing: { toJSON(): unknown }) =>
      Object.values((drawing.toJSON() as { shapes: Record<string, { d?: string }> }).shapes).at(-1)
        ?.d;
    const r2 = (n: number) => String(Math.round(n * 100) / 100);

    const opened = (labels?: "ja") => {
      const t = setup({}, labels);
      const points = () =>
        t.details().querySelector<HTMLDetailsElement>('details[data-section="points"]')!;
      const rows = () => [...points().querySelectorAll<HTMLElement>(".p2d-point")];
      const field = (row: number, name: string) => {
        const label = [...(rows()[row]?.querySelectorAll("label") ?? [])].find(
          (l) => l.textContent === name,
        );
        return document.getElementById(label?.htmlFor ?? "") as HTMLInputElement;
      };
      const set = (row: number, name: string, value: string) => {
        field(row, name).value = value;
        field(row, name).dispatchEvent(new Event("change"));
      };
      const more = () => points().querySelector<HTMLButtonElement>(".p2d-points-all")!;
      const quick = (name: string) =>
        [...t.details().querySelectorAll("button")].find(
          (b) => b.textContent === name && !b.hidden,
        );
      const info = () => t.drawing.get(t.drawing.selected as Path2D);
      const show = (path: Path2D) => {
        t.drawing.select(path);
        t.details().open = true;
        points().open = true;
      };
      return { ...t, points, rows, field, set, more, quick, info, show };
    };

    it("is a closed details in the path section, with a row for each command", () => {
      const { drawing, line, details, points, rows, field } = opened();
      drawing.select(line);
      expect(points().open).toBe(false);
      expect(details().contains(points())).toBe(true);
      expect(points().querySelector("summary")?.textContent).toBe("Points");
      expect(rows().map((r) => r.querySelector(".p2d-point-kind")?.textContent)).toEqual([
        "M",
        "L",
      ]);
      expect([field(0, "X").value, field(0, "Y").value]).toEqual(["10", "10"]);
      expect([field(1, "X").value, field(1, "Y").value]).toEqual(["100", "100"]);
      expect(rows()[1]?.getAttribute("aria-label")).toBe("L 2");
    });

    it("moves an end point on Enter or when left, as one undo step, and puts back what is no number", async () => {
      const { drawing, line, show, field, set, info } = opened();
      show(line);
      await typeInto(field(1, "X"), "150{Enter}");
      expect(info()?.d).toBe("M10 10L150 100");
      expect(field(1, "X").value).toBe("150");
      set(1, "Y", "40");
      expect(info()?.d).toBe("M10 10L150 40");
      set(0, "X", "");
      expect(info()?.d).toBe("M10 10L150 40");
      expect(field(0, "X").value).toBe("10");
      drawing.undo();
      drawing.undo();
      expect(drawing.paths[0]).toBe(line);
      expect(info()?.d).toBe("M10 10L100 100");
    });

    it("changes the control points and the radii on their own, and not to 0", () => {
      const { drawing, show, field, set, info } = opened();
      const curve = drawing.add("M50 400C100 300 150 500 200 400Q250 300 300 400", {
        strokeStyle: "#000",
      });
      show(curve);
      set(1, "C1 X", "110");
      set(1, "C2 Y", "510");
      expect(info()?.d).toBe("M50 400C110 300 150 510 200 400Q250 300 300 400");
      set(2, "Q Y", "250");
      expect(info()?.d).toBe("M50 400C110 300 150 510 200 400Q250 250 300 400");
      expect(field(1, "C1 X").value).toBe("110");
      const arc = drawing.add("M10 10A20 10 0 0 1 60 40L100 100", { strokeStyle: "#000" });
      show(arc);
      set(1, "RX", "30");
      expect(info()?.d).toBe("M10 10A30 10 0 0 1 60 40L100 100");
      set(1, "RY", "0");
      expect(info()?.d).toBe("M10 10A30 10 0 0 1 60 40L100 100");
      expect(field(1, "RY").value).toBe("10");
    });

    it("moves the curves beside a point of a pen line and no other number, and editTool goes on from there", () => {
      const { drawing, canvas, show, rows, field, set, info } = opened();
      drawing.tool = penTool();
      drag(canvas, WAVE);
      const wave = drawing.paths.at(-1) as Path2D;
      show(wave);
      const drawn = savedD(drawing);
      expect(drawn).toMatch(/^M[\d.]+ [\d.]+c/);
      const before = info()?.d;
      const count = commandsOf(before).length;
      expect(count).toBeGreaterThan(5);
      expect(rows().length).toBe(Math.min(count, 30));
      const k = Math.min(count, 30) >> 1;
      const [ax, ay] = [Number(field(k, "X").value), Number(field(k, "Y").value)];

      set(k, "X", r2(ax + 25));
      expect(changedAt(before, info()?.d)).toEqual([k, k + 1]);
      expect([field(k, "X").value, field(k, "Y").value]).toEqual([r2(ax + 25), r2(ay)]);
      drawing.undo();
      expect(info()?.d).toBe(before);
      expect(savedD(drawing)).toBe(drawn);

      set(k, "C1 Y", "123");
      expect(changedAt(before, info()?.d)).toEqual([k]);
      drawing.undo();
      set(k, "C2 X", "321");
      expect(changedAt(before, info()?.d)).toEqual([k]);
      drawing.undo();

      set(k, "Y", r2(ay + 30));
      const edited = info()?.d;
      const letters = commandsOf(edited)
        .map((c) => c[0])
        .join("");
      drawing.tool = editTool();
      const node = parsePath(edited ?? "")?.[k]?.slice(-2) as [number, number];
      drag(canvas, [node, [node[0] + 12, node[1] - 20]]);
      const after = info()?.d;
      expect(
        commandsOf(after)
          .map((c) => c[0])
          .join(""),
      ).toBe(letters);
      expect(changedAt(edited, after)).toEqual([k, k + 1]);
      expect(savedD(drawing)).toMatch(/^M[\d.]+ [\d.]+c/);
      const moved = parsePath(after ?? "")?.[k]?.slice(-2) as [number, number];
      expect(moved[0]).toBeCloseTo(node[0] + 12, 0);
      expect(moved[1]).toBeCloseTo(node[1] - 20, 0);
    });

    it("closes and opens a polyline as one undo step, and the closing side gets the line", async () => {
      const { drawing, canvas, show, quick, info } = opened();
      const open = drawing.add(POLYLINE, {
        strokeStyle: "#000000",
        fillStyle: "#ffd43b",
        lineWidth: 10,
      });
      show(open);
      expect(quick("Open path")).toBeUndefined();
      const side = () => {
        const scale = canvas.width / 800;
        const [r, g, b] = canvas
          .getContext("2d")!
          .getImageData(Math.round(350 * scale), Math.round(150 * scale), 1, 1).data;
        return [r, g, b];
      };
      await vi.waitFor(() => expect(side()).not.toEqual([0, 0, 0]));
      quick("Close path")!.click();
      expect(info()?.d).toBe(`${POLYLINE}Z`);
      expect(quick("Close path")).toBeUndefined();
      await vi.waitFor(() => expect(side()).toEqual([0, 0, 0]));
      drawing.undo();
      expect(drawing.paths.at(-1)).toBe(open);
      expect(info()?.d).toBe(POLYLINE);
      quick("Close path")!.click();
      quick("Open path")!.click();
      expect(info()?.d).toBe(POLYLINE);
    });

    it("has no Close path for a box, an arc, a line of one side or more than one line", () => {
      const { drawing, show, rect, line, quick } = opened();
      const paths = ["M0 0A5 5 0 0 1 10 0L20 20", "M0 0L10 0M20 20L30 30L40 20"].map((d) =>
        drawing.add(d, { strokeStyle: "#000" }),
      );
      for (const path of [rect, line, ...paths]) {
        show(path);
        expect(quick("Close path")).toBeUndefined();
        expect(quick("Open path")).toBeUndefined();
      }
    });

    it("switches to the edit tool with the shape still selected", () => {
      const { drawing, editor, line, show, quick } = opened();
      show(line);
      const button = quick("Edit on canvas")!;
      expect(button.getAttribute("aria-pressed")).toBe("false");
      button.click();
      expect(editor.tool).toBe("edit");
      expect(drawing.selected).toBe(line);
      expect(button.getAttribute("aria-pressed")).toBe("true");
      editor.setTool("pen");
      expect(button.getAttribute("aria-pressed")).toBe("false");
    });

    it("leaves the edit button out when the editor has no edit tool", () => {
      const { drawing } = setupDrawing(draw);
      const editor = createEditor(drawing, { tools: [pen()] });
      const path = drawing.add("M10 10L100 100", { strokeStyle: "#000" });
      const panel = mountPanel(box(), editor, new Map());
      later(() => {
        panel.destroy();
        editor.destroy();
      });
      drawing.select(path);
      const button = panel.element.querySelector<HTMLElement>(".p2d-edit-points");
      expect(button?.hidden).toBe(true);
    });

    it("shows 30 rows of a long path, all with the button, and starts over for another shape", async () => {
      const { drawing, show, rows, more, line, rect, info } = opened();
      const long = drawing.add(
        `M0 0${Array.from({ length: 39 }, (_, i) => `L${i + 1} ${(i % 2) * 10}`).join("")}`,
        { strokeStyle: "#000" },
      );
      show(long);
      expect(rows()).toHaveLength(30);
      expect(more().hidden).toBe(false);
      expect(more().textContent).toBe("Show all 40 points");
      more().click();
      expect(rows()).toHaveLength(40);
      expect(more().hidden).toBe(true);
      expect(document.activeElement).toBe(rows()[30]?.querySelector("input"));
      drawing.select(line);
      expect(rows()).toHaveLength(2);
      drawing.select(long);
      expect(rows()).toHaveLength(30);
      drawing.select(rect);
      expect(more().hidden).toBe(true);
      expect(info()?.d).toBe("M200 200L300 200L300 300L200 300Z");
    });

    it("keeps its row while a value is changed, and does nothing while the editor is disabled", () => {
      const { editor, line, show, rows, set, info } = opened();
      show(line);
      const row = rows()[1];
      set(1, "X", "120");
      expect(rows()[1]).toBe(row);
      editor.disabled = true;
      set(1, "X", "130");
      expect(info()?.d).toBe("M10 10L120 100");
    });

    it("speaks the words of the editor", () => {
      const { line, show, details, points } = opened("ja");
      show(line);
      expect(points().querySelector("summary")?.textContent).toBe("頂点");
      expect(details().textContent).toContain("キャンバスで点を編集");
    });
  });

  // every theme and language in Chromium; in WebKit and Firefox each theme and each language once
  const axeCases =
    server.browser === "chromium"
      ? ([
          ["light", undefined],
          ["light", "ja"],
          ["dark", undefined],
          ["dark", "ja"],
        ] as const)
      : ([
          ["light", undefined],
          ["dark", "ja"],
        ] as const);
  for (const [theme, labels] of axeCases) {
    it(`has no accessibility problems that axe-core finds, open, wrong and disabled: ${theme}, ${labels ?? "en"}`, async () => {
      const {
        drawing,
        editor,
        rect,
        line,
        container,
        details,
        styleDetails,
        geometry,
        dashText,
        textarea,
        text,
        noneOf,
      } = setup({}, labels);
      container.dataset.p2dTheme = theme;
      container.style.background = theme === "dark" ? "#15171a" : "#ffffff";
      drawing.select(line);
      expect(noneOf(0).disabled).toBe(true);
      text(0).value = "";
      text(0).dispatchEvent(new Event("change"));
      expect(text(0).getAttribute("aria-invalid")).toBe("true");
      expect(await axeViolations(container)).toEqual([]);
      for (const d of [
        "M50 400C100 300 150 500 200 400Q250 300 300 400",
        "M10 10A20 10 0 0 1 60 40",
      ]) {
        drawing.select(drawing.add(d, { strokeStyle: "#000" }));
        details().open = true;
        details().querySelector<HTMLDetailsElement>("details")!.open = true;
        expect(await axeViolations(container)).toEqual([]);
      }
      drawing.select(rect);
      details().open = true;
      styleDetails().open = true;
      geometry().open = true;
      dashText().value = "1 x";
      dashText().dispatchEvent(new Event("change"));
      expect(dashText().getAttribute("aria-invalid")).toBe("true");
      // set without userEvent: Firefox crashes when axe runs after userEvent typed into a field
      textarea().value = "M1 1L2 x";
      textarea().dispatchEvent(new Event("input"));
      text(0).value = "reddish";
      text(0).dispatchEvent(new Event("change"));
      expect(text(0).getAttribute("aria-invalid")).toBe("true");
      await vi.waitFor(
        () => expect(textarea().getAttribute("aria-invalid")).toBe("true"),
        FIELD_CHECK_WAIT,
      );
      expect(await axeViolations(container)).toEqual([]);
      editor.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
    });
  }

  describe.runIf(server.browser === "chromium")("in forced colors (Windows high contrast)", () => {
    const emulate = (value: "active" | "none") =>
      cdp().send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value }] });

    it("keeps the slider and the disabled None box visible and tells the fields apart", async () => {
      await emulate("active");
      later(() => void emulate("none"));
      const { drawing, line, opacity, noneOf, text } = setup();
      drawing.select(line);
      const range = getComputedStyle(opacity());
      expect(opacity().checkVisibility()).toBe(true);
      expect(Number.parseFloat(range.height)).toBeGreaterThanOrEqual(32);
      expect(noneOf(0).disabled).toBe(true);
      expect(noneOf(0).checkVisibility()).toBe(true);
      expect(getComputedStyle(text(0)).borderTopStyle).toBe("solid");
      opacity().focus();
      expect(getComputedStyle(opacity()).outlineStyle).not.toBe("none");
    });
  });
});
