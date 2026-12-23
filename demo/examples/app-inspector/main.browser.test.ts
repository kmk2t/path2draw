import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { errorOf, fire, setup, typeInto } from "../../testing/app-inspector-fields.ts";
import { mountAppWithLayers } from "../../testing/app-layers-mount.ts";
import { openPage } from "../../testing/page.ts";
import { addShape, shapeOf } from "../../testing/shapes.ts";
import { openLayers } from "../../testing/ui.ts";
import html from "./index.html?raw";

describe("the details of the selected shape", () => {
  it("shows the selected shape only, titled with its name in the list", () => {
    const { drawing, line, inspector, root } = setup();
    expect(inspector().hidden).toBe(true);
    drawing.select([line]);
    expect(inspector().hidden).toBe(false);
    expect(inspector().querySelector("legend")?.textContent).toBe("Line");
    expect(inspector().querySelector("legend")?.textContent).toBe(
      root.querySelector('.p2d-layer-row[aria-current="true"] .p2d-layer-name')?.textContent,
    );
    expect(inspector().checkVisibility()).toBe(true);
    drawing.select([]);
    expect(inspector().checkVisibility()).toBe(false);
  });

  it("shows the line color, the fill, the width and the path data of the shape", () => {
    const { drawing, rect, swatch, text, none, width, textarea } = setup();
    drawing.select([rect]);
    expect([swatch(0).value, text(0).value]).toEqual(["#1c7ed6", "#1c7ed6"]);
    expect([none().checked, swatch(1).value, text(1).value]).toEqual([false, "#ffd43b", "#ffd43b"]);
    expect(width().value).toBe("2");
    expect(textarea().value).toBe(shapeOf(drawing, rect)?.d);
  });

  it("recolors the line with the swatch, as one undo step", () => {
    const { drawing, line, swatch } = setup();
    drawing.select([line]);
    fire(swatch(0), "#2f9e44", "change");
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#2f9e44");
    drawing.undo();
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#e03131");
    expect(swatch(0).value).toBe("#e03131");
  });

  it("takes any CSS color in the text field on Enter, also one that is not in the palette", async () => {
    const { drawing, line, text, swatch } = setup();
    drawing.select([line]);
    await typeInto(text(0), "rgb(10 20 30 / .5){Enter}");
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("rgb(10 20 30 / .5)");
    expect(swatch(0).value).toBe("#0a141e");
    drawing.undo();
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#e03131");
    expect(text(0).value).toBe("#e03131");
  });

  it("writes the color when the field is left", async () => {
    const { drawing, line, text, width } = setup();
    drawing.select([line]);
    await typeInto(text(0), "rebeccapurple");
    width().focus();
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("rebeccapurple");
  });

  it('says "Not a color" for a text that is no color, and leaves the shape as it is', async () => {
    const { drawing, line, text } = setup();
    drawing.select([line]);
    const before = drawing.toJSON();
    await typeInto(text(0), "reddish{Enter}");
    expect(text(0).getAttribute("aria-invalid")).toBe("true");
    expect(errorOf(text(0))).toBe("Not a color");
    expect(drawing.toJSON()).toEqual(before);
    await typeInto(text(0), "red{Enter}");
    expect(text(0).hasAttribute("aria-invalid")).toBe(false);
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("red");
  });

  it("takes the fill away with None, and fills with the line color when None is unchecked", async () => {
    const { drawing, rect, line, none, text } = setup();
    drawing.select([rect]);
    await userEvent.click(none());
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("fillStyle");
    expect(none().checked).toBe(true);
    expect(text(1).value).toBe("");
    drawing.select([line]);
    expect(none().checked).toBe(true);
    await userEvent.click(none());
    expect(shapeOf(drawing, line)?.style.fillStyle).toBe("#e03131");
  });

  it("takes the line away with None, so that only the fill is left, as one undo step", async () => {
    const { drawing, rect, noneOf, swatch, text, width } = setup();
    drawing.select([rect]);
    expect(width().disabled).toBe(false);
    await userEvent.click(noneOf(0));
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("strokeStyle");
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("#ffd43b");
    expect(noneOf(0).checked).toBe(true);
    expect(text(0).value).toBe("");
    expect(width().disabled).toBe(true);
    expect(noneOf(1).disabled).toBe(true);
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#1c7ed6");
    expect(noneOf(0).checked).toBe(false);
    expect(width().disabled).toBe(false);
    expect(swatch(0).value).toBe("#1c7ed6");
  });

  it("puts back the color the line had when None is unchecked again", async () => {
    const { drawing, rect, noneOf, text } = setup();
    drawing.select([rect]);
    await userEvent.click(noneOf(0));
    await userEvent.click(noneOf(0));
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#1c7ed6");
    expect(text(0).value).toBe("#1c7ed6");
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("strokeStyle");
  });

  it("does not take the last of the line and the fill away", async () => {
    const { drawing, line, rect, noneOf, text } = setup();
    drawing.select([line]);
    expect(noneOf(0).disabled).toBe(true);
    expect(noneOf(0).title).toBe("Line and fill cannot both be None");
    expect(noneOf(1).disabled).toBe(false);
    drawing.select([rect]);
    await userEvent.click(noneOf(0));
    expect(noneOf(1).disabled).toBe(true);
    expect(noneOf(1).title).toBe("Line and fill cannot both be None");
    expect(noneOf(0).disabled).toBe(false);
    drawing.select([line]);
    const before = drawing.toJSON();
    await typeInto(text(0), "{Enter}");
    expect(text(0).getAttribute("aria-invalid")).toBe("true");
    expect(errorOf(text(0))).toBe("Line and fill cannot both be None");
    expect(drawing.toJSON()).toEqual(before);
  });

  it("takes the line away when its text is emptied and the fill is there", async () => {
    const { drawing, rect, text } = setup();
    drawing.select([rect]);
    await typeInto(text(0), "{Enter}");
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("strokeStyle");
    expect(text(0).hasAttribute("aria-invalid")).toBe(false);
  });

  it("takes a shape with neither line nor fill, and lets either one back", async () => {
    const { drawing, noneOf, width, text } = setup();
    const ghost = addShape(drawing, "M10 10L50 50", {});
    drawing.select([ghost]);
    expect([noneOf(0).checked, noneOf(1).checked]).toEqual([true, true]);
    expect([noneOf(0).disabled, noneOf(1).disabled]).toEqual([false, false]);
    expect(width().disabled).toBe(true);
    await userEvent.click(noneOf(1));
    expect(shapeOf(drawing, ghost)?.style.fillStyle).toBe("#1f2328");
    expect(noneOf(1).disabled).toBe(true);
    expect(text(1).value).toBe("#1f2328");
  });

  it("turns the line on again when a color is typed while it is off", async () => {
    const { drawing, rect, noneOf, text } = setup();
    drawing.select([rect]);
    await userEvent.click(noneOf(0));
    await typeInto(text(0), "red{Enter}");
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("red");
    expect(noneOf(0).checked).toBe(false);
  });

  it("keeps the alpha of a color that is see-through", () => {
    const { drawing, rect, text, swatch } = setup();
    const clear = addShape(drawing, "M0 0L5 0L5 5Z", { fillStyle: "rgba(10, 20, 30, 0.5)" });
    drawing.select([clear]);
    expect(text(1).value).toBe("rgba(10, 20, 30, 0.5)");
    expect(swatch(1).value).toBe("#0a141e");
    drawing.select([rect]);
    expect(text(1).value).toBe("#ffd43b");
  });

  it("changes the opacity with the slider: one undo step, when it is let go", () => {
    const { drawing, rect, opacity, inspector } = setup();
    drawing.select([rect]);
    const out = inspector().querySelector(".p2d-inspector-row > output") as HTMLOutputElement;
    expect([opacity().min, opacity().max, opacity().value, out.value]).toEqual([
      "0",
      "100",
      "100",
      "100%",
    ]);
    const before = drawing.toJSON();
    for (const v of ["80", "60", "40"]) {
      fire(opacity(), v, "input");
      expect([out.value, opacity().getAttribute("aria-valuetext")]).toEqual([`${v}%`, `${v}%`]);
    }
    expect(drawing.toJSON()).toEqual(before);
    expect(drawing.canUndo).toBe(true);
    opacity().dispatchEvent(new Event("change", { bubbles: true }));
    expect(shapeOf(drawing, rect)?.style.globalAlpha).toBe(0.4);
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style.globalAlpha).toBeUndefined();
    expect(opacity().value).toBe("100");
    expect(out.value).toBe("100%");
  });

  it("shows and puts back the opacity of a shape, and leaves 100% as it is", () => {
    const { drawing, rect, opacity } = setup();
    const faint = addShape(drawing, "M0 0L5 0L5 5Z", { strokeStyle: "red", globalAlpha: 0.25 });
    drawing.select([faint]);
    expect(opacity().value).toBe("25");
    fire(opacity(), "100", "change");
    expect(shapeOf(drawing, faint)?.style).not.toHaveProperty("globalAlpha");
    drawing.select([rect]);
    opacity().dispatchEvent(new Event("change", { bubbles: true }));
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("globalAlpha");
  });

  it("changes the width on Enter, and puts it back when it is not more than 0", async () => {
    const { drawing, line, width } = setup();
    drawing.select([line]);
    await typeInto(width(), "9{Enter}");
    expect(shapeOf(drawing, line)?.style.lineWidth).toBe(9);
    await typeInto(width(), "0{Enter}");
    expect(shapeOf(drawing, line)?.style.lineWidth).toBe(9);
    expect(width().value).toBe("9");
  });

  it("fills the fields again for another shape, and drops what was typed", async () => {
    const { drawing, line, rect, text, textarea, details, inspector } = setup();
    drawing.select([line]);
    details().open = true;
    await typeInto(textarea(), "M1 1L2 x");
    drawing.select([rect]);
    expect(inspector().querySelector("legend")?.textContent).toBe("Rectangle");
    expect(text(0).value).toBe("#1c7ed6");
    expect(textarea().value).toBe(shapeOf(drawing, rect)?.d);
    expect(textarea().hasAttribute("aria-invalid")).toBe(false);
  });

  it("follows a change of the shape from elsewhere: the palette and the widths of the app", async () => {
    const { drawing, line, root, text, width } = setup({ paintPopover: false });
    drawing.select([line]);
    await userEvent.click(root.querySelector('.p2d-palette [title="Orange"]') as Element);
    await userEvent.click(root.querySelector('.p2d-widths [title="Thick"]') as Element);
    expect(text(0).value).toBe("#f08c00");
    expect(width().value).toBe("12");
    expect(shapeOf(drawing, line)?.style).toMatchObject({ strokeStyle: "#f08c00", lineWidth: 12 });
  });

  it("is disabled while the app is", () => {
    const { app, drawing, line, inspector, textarea } = setup();
    drawing.select([line]);
    app.disabled = true;
    expect(inspector().disabled).toBe(true);
    expect(textarea().matches(":disabled")).toBe(true);
    app.disabled = false;
    expect(inspector().disabled).toBe(false);
  });

  it("uses the words of lang", () => {
    const { drawing, line, inspector } = setup({ lang: "ja" });
    drawing.select([line]);
    const text = inspector().textContent;
    for (const word of [
      "線",
      "塗り",
      "なし",
      "太さ",
      "不透明度",
      "形のデータ（SVG パス）",
      "反映",
      "戻す",
    ]) {
      expect(text).toContain(word);
    }
  });

  it("is left out with inspector: false", () => {
    const { drawing, root } = mountAppWithLayers({ inspector: false });
    drawing.select([addShape(drawing, "M10 10L100 100", { strokeStyle: "#000" })]);
    expect(root.querySelector(".p2d-inspector")).toBeNull();
    expect(root.querySelector(".p2d-layers")).not.toBeNull();
  });
});

describe("the details of a color", () => {
  const more = (inspector: HTMLElement, i: number) =>
    inspector.querySelectorAll<HTMLDetailsElement>(".p2d-color-more")[i] as HTMLDetailsElement;
  const alphaOf = (m: HTMLElement) =>
    m.querySelector<HTMLInputElement>('input[type="range"]') as HTMLInputElement;

  it("is a folded details under the text field of the line, the fill and the shadow", () => {
    const { drawing, rect, inspector } = setup();
    drawing.select([rect]);
    expect(inspector().querySelectorAll(".p2d-color-more")).toHaveLength(3);
    expect(more(inspector(), 0).open).toBe(false);
    expect(more(inspector(), 0).closest(".p2d-color-field")).not.toBeNull();
    expect(alphaOf(more(inspector(), 1)).value).toBe("100");
  });

  it("sets the alpha of the line and of the fill when the slider is let go: rgba(), one undo step each", () => {
    const { drawing, rect, inspector, text, swatch } = setup();
    drawing.select([rect]);
    const line = alphaOf(more(inspector(), 0));
    fire(line, "40", "input");
    fire(line, "25", "input");
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#1c7ed6");
    expect(line.getAttribute("aria-valuetext")).toBe("25%");
    line.dispatchEvent(new Event("change", { bubbles: true }));
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("rgba(28, 126, 214, 0.25)");
    expect(text(0).value).toBe("rgba(28, 126, 214, 0.25)");
    expect(swatch(0).value).toBe("#1c7ed6");
    fire(alphaOf(more(inspector(), 1)), "0", "input", "change");
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("rgba(255, 212, 59, 0)");
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("#ffd43b");
    expect(alphaOf(more(inspector(), 1)).value).toBe("100");
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#1c7ed6");
  });

  it("keeps the alpha when the color input of the field gives a new color", () => {
    const { drawing, rect, swatch } = setup();
    const clear = addShape(drawing, "M0 0L5 0L5 5Z", { fillStyle: "rgba(10, 20, 30, 0.5)" });
    drawing.select([clear]);
    fire(swatch(1), "#ff0000", "change");
    expect(shapeOf(drawing, clear)?.style.fillStyle).toBe("rgba(255, 0, 0, 0.5)");
    drawing.select([rect]);
    fire(swatch(1), "#00ff00", "change");
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("#00ff00");
  });

  it("takes HEX, RGB and HSL, and says Not a color for a HEX that is none", () => {
    const { drawing, line, inspector } = setup();
    drawing.select([line]);
    const m = more(inspector(), 0);
    const hex = m.querySelector<HTMLInputElement>('input[type="text"]') as HTMLInputElement;
    const numbers = () => [...m.querySelectorAll<HTMLInputElement>('input[type="number"]')];
    expect(hex.value).toBe("#e03131");
    fire(hex, "hsl(120 100% 25% / 0.5)", "change");
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("rgba(0, 128, 0, 0.5)");
    const format = m.querySelector<HTMLSelectElement>("select") as HTMLSelectElement;
    fire(format, "rgb", "change");
    expect(numbers().map((n) => n.value)).toEqual(["0", "128", "0"]);
    fire(numbers()[0] as HTMLInputElement, "255", "input", "change");
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("rgba(255, 128, 0, 0.5)");
    fire(format, "hsl", "change");
    expect(numbers().map((n) => n.value)).toEqual(["30", "100", "50"]);
    fire(format, "hex", "change");
    fire(hex, "nope", "change");
    expect(hex.getAttribute("aria-invalid")).toBe("true");
    expect(m.querySelector(".p2d-inspector-error")?.textContent).toBe("Not a color");
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("rgba(255, 128, 0, 0.5)");
    drawing.undo();
    drawing.undo();
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#e03131");
  });

  it("lists the recent colors of the app, and one press puts it on the line", () => {
    const { drawing, line, root, inspector, text } = setup({ paintPopover: false });
    drawing.select([line]);
    const custom = root.querySelector<HTMLInputElement>(
      ".p2d-palette .p2d-custom-color",
    ) as HTMLInputElement;
    for (const color of ["#0ca678", "#f783ac"]) fire(custom, color, "input", "change");
    const chips = [...more(inspector(), 0).querySelectorAll<HTMLButtonElement>(".p2d-color-chip")];
    expect(chips.map((c) => c.dataset.color)).toEqual(["#f783ac", "#0ca678"]);
    expect(more(inspector(), 0).querySelector<HTMLElement>(".p2d-color-recent")?.hidden).toBe(
      false,
    );
    (chips[1] as HTMLButtonElement).click();
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#0ca678");
    expect(text(0).value).toBe("#0ca678");
  });

  it("is left out with customColor: false, and is disabled with the app", () => {
    const off = setup({ customColor: false });
    off.drawing.select([off.line]);
    expect(off.inspector().querySelector(".p2d-color-more")).toBeNull();
    expect(off.swatch(0)).not.toBeNull();

    const on = setup();
    on.drawing.select([on.line]);
    on.app.disabled = true;
    expect(alphaOf(more(on.inspector(), 0)).matches(":disabled")).toBe(true);
  });
});

describe("the page app-inspector", () => {
  it("shows the details of the shape it selects, and a color typed there recolors the shape", async () => {
    openPage(html);
    await import("./main.ts");
    openLayers(document);
    const inspector = document.querySelector<HTMLFieldSetElement>(
      ".p2d-inspector",
    ) as HTMLFieldSetElement;
    expect(inspector.hidden).toBe(false);
    expect(inspector.querySelector("legend")?.textContent).toBe("Shape");
    const field = inspector.querySelector<HTMLInputElement>(
      'input[aria-label="Line"]',
    ) as HTMLInputElement;
    expect(field.value).toBe("#1c7ed6");
    await typeInto(field, "#2f9e44{Enter}");
    expect(field.value).toBe("#2f9e44");
    await userEvent.click(document.querySelectorAll(".p2d-layer-name")[1] as Element);
    expect(inspector.querySelector("legend")?.textContent).toBe("Pen");
  });
});
