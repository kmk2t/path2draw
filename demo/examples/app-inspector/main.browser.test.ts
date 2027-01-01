import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { fire, setup, typeInto } from "../../testing/app-inspector-fields.ts";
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
    const { drawing, rect, target, custom, picked, width, textarea } = setup();
    drawing.select([rect]);
    expect(target("fill").getAttribute("aria-checked")).toBe("true");
    expect(custom().value).toBe("#ffd43b");
    target("stroke").click();
    expect(picked()).toBe("#1c7ed6");
    expect(width().value).toBe("2");
    expect(textarea().value).toBe(shapeOf(drawing, rect)?.d);
  });

  it("names what is always open (Color, Width, Opacity), and tells those names from the names of fields", () => {
    const { drawing, rect, inspector, colors, width, opacity, dash, styleDetails } = setup();
    drawing.select([rect]);
    const parts = [...inspector().querySelectorAll<HTMLElement>(":scope > .p2d-inspector-part")]
      .filter((part) => part.checkVisibility())
      .map((part) => part.firstElementChild as HTMLElement);
    expect(parts.map((name) => name.textContent)).toEqual(["Color", "Width", "Opacity"]);
    // Each name is over what it names: the colors, the widths with the exact width, the slider
    const [color, widthName, opacityName] = parts as [HTMLElement, HTMLElement, HTMLElement];
    // Firefox gives the two edges of one line a few hundred-thousandths of a pixel apart
    const top = (element: Element) => element.getBoundingClientRect().top + 0.5;
    expect(color.getBoundingClientRect().bottom).toBeLessThanOrEqual(top(colors()));
    const widths = inspector().querySelector(".p2d-widths") as HTMLElement;
    expect(widthName.getBoundingClientRect().bottom).toBeLessThanOrEqual(top(widths));
    expect(width().getBoundingClientRect().left + 0.5).toBeGreaterThanOrEqual(
      widths.getBoundingClientRect().right,
    );
    expect(width().getBoundingClientRect().top).toBeLessThan(widths.getBoundingClientRect().bottom);
    expect(opacityName.getBoundingClientRect().bottom).toBeLessThanOrEqual(top(opacity()));
    // The legend of the swatches already says "Color" to a screen reader; the other two are labels
    expect(color.getAttribute("aria-hidden")).toBe("true");
    expect([widthName, opacityName].map((name) => (name as HTMLLabelElement).control)).toEqual([
      width(),
      opacity(),
    ]);
    // The name of a part looks like the summary of a folded part, not like the name of a field
    const summary = styleDetails().querySelector("summary") as HTMLElement;
    const field = dash().parentElement?.firstElementChild as HTMLElement;
    const look = (element: HTMLElement) => {
      const { color: ink, fontWeight } = getComputedStyle(element);
      return [ink, fontWeight];
    };
    for (const name of parts) expect(look(name)).toEqual(look(summary));
    expect(look(field)).not.toEqual(look(summary));
  });

  it("recolors the line with the color input, as one undo step", () => {
    const { drawing, line, custom, picked } = setup();
    drawing.select([line]);
    fire(custom(), "#2f9e44", "change");
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#2f9e44");
    drawing.undo();
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#e03131");
    expect(picked()).toBe("#e03131");
  });

  it("takes the fill away with None, and fills again with a color that is pressed", () => {
    const { drawing, rect, line, target, none, chip, picked } = setup();
    drawing.select([rect]);
    none().click();
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("fillStyle");
    expect(none().checked).toBe(true);
    drawing.select([line]);
    target("fill").click();
    expect(none().checked).toBe(true);
    chip("Red").click();
    expect(shapeOf(drawing, line)?.style.fillStyle).toBe("#e03131");
    expect(picked()).toBe("#e03131");
  });

  it("takes the line away with None, so that only the fill is left, as one undo step", () => {
    const { drawing, rect, target, none, picked, width } = setup();
    drawing.select([rect]);
    target("stroke").click();
    expect(width().disabled).toBe(false);
    none().click();
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("strokeStyle");
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("#ffd43b");
    expect(none().checked).toBe(true);
    expect(width().disabled).toBe(true);
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#1c7ed6");
    expect(none().checked).toBe(false);
    expect(width().disabled).toBe(false);
    expect(picked()).toBe("#1c7ed6");
  });

  it("does not take the last of the line and the fill away", () => {
    const { drawing, line, rect, target, none } = setup();
    drawing.select([line]);
    expect(none().disabled).toBe(true);
    expect(none().closest("label")?.title).toBe("Line and fill cannot both be None");
    target("fill").click();
    expect(none().disabled).toBe(false);
    drawing.select([rect]);
    target("stroke").click();
    none().click();
    target("fill").click();
    expect(none().disabled).toBe(true);
    expect(none().closest("label")?.title).toBe("Line and fill cannot both be None");
  });

  it("takes a shape with neither line nor fill, and lets either one back", () => {
    const { drawing, target, none, chip, width } = setup();
    const ghost = addShape(drawing, "M10 10L50 50", {});
    drawing.select([ghost]);
    expect([none().checked, none().disabled]).toEqual([true, false]);
    target("fill").click();
    expect([none().checked, none().disabled]).toEqual([true, false]);
    expect(width().disabled).toBe(true);
    chip("Black").click();
    expect(shapeOf(drawing, ghost)?.style.fillStyle).toBe("#1f2328");
    expect(none().disabled).toBe(true);
  });

  it("keeps the alpha of a color that is see-through", () => {
    const { drawing, rect, colors, custom } = setup();
    const clear = addShape(drawing, "M0 0L5 0L5 5Z", { fillStyle: "rgba(10, 20, 30, 0.5)" });
    drawing.select([clear]);
    const alpha = colors().querySelector<HTMLInputElement>(".p2d-color-alpha") as HTMLInputElement;
    expect([custom().value, alpha.value]).toEqual(["#0a141e", "50"]);
    drawing.select([rect]);
    expect([custom().value, alpha.value]).toEqual(["#ffd43b", "100"]);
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
    const { drawing, line, rect, picked, custom, textarea, details, inspector } = setup();
    drawing.select([line]);
    expect(picked()).toBe("#e03131");
    details().open = true;
    await typeInto(textarea(), "M1 1L2 x");
    drawing.select([rect]);
    expect(inspector().querySelector("legend")?.textContent).toBe("Rectangle");
    expect(custom().value).toBe("#ffd43b");
    expect(textarea().value).toBe(shapeOf(drawing, rect)?.d);
    expect(textarea().hasAttribute("aria-invalid")).toBe(false);
  });

  it("follows a change of the shape from elsewhere: the palette and the widths of the app", () => {
    const { drawing, line, root, picked, width } = setup({ paintPopover: false });
    drawing.select([line]);
    const outside = (selector: string) =>
      [...root.querySelectorAll<HTMLElement>(selector)].find(
        (found) => !found.closest(".p2d-inspector"),
      ) as HTMLElement;
    outside('.p2d-palette [title="Orange"]').click();
    outside('.p2d-widths [title="Thick"]').click();
    expect(picked()).toBe("#f08c00");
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
    expect(inspector().querySelector('input[aria-label="なし"]')).not.toBeNull();
    for (const word of [
      "線",
      "塗り",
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

  it("is a folded details under the colors and under the color of the shadow", () => {
    const { drawing, rect, inspector } = setup();
    drawing.select([rect]);
    expect(inspector().querySelectorAll(".p2d-color-more")).toHaveLength(2);
    expect(more(inspector(), 0).open).toBe(false);
    expect(more(inspector(), 0).closest(".p2d-palette")).not.toBeNull();
    expect(alphaOf(more(inspector(), 0)).value).toBe("100");
  });

  it("sets the alpha of the fill and of the line when the slider is let go: rgba(), one undo step each", () => {
    const { drawing, rect, inspector, target } = setup();
    drawing.select([rect]);
    const alpha = alphaOf(more(inspector(), 0));
    fire(alpha, "40", "input");
    fire(alpha, "25", "input");
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("#ffd43b");
    expect(alpha.getAttribute("aria-valuetext")).toBe("25%");
    alpha.dispatchEvent(new Event("change", { bubbles: true }));
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("rgba(255, 212, 59, 0.25)");
    target("stroke").click();
    expect(alpha.value).toBe("100");
    fire(alpha, "0", "input", "change");
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("rgba(28, 126, 214, 0)");
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#1c7ed6");
    expect(alpha.value).toBe("100");
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("#ffd43b");
  });

  it("keeps the alpha when the color input gives a new color", () => {
    const { drawing, rect, custom } = setup();
    const clear = addShape(drawing, "M0 0L5 0L5 5Z", { fillStyle: "rgba(10, 20, 30, 0.5)" });
    drawing.select([clear]);
    fire(custom(), "#ff0000", "change");
    expect(shapeOf(drawing, clear)?.style.fillStyle).toBe("rgba(255, 0, 0, 0.5)");
    drawing.select([rect]);
    fire(custom(), "#00ff00", "change");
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
    const { drawing, line, root, inspector, custom } = setup({ paintPopover: false });
    drawing.select([line]);
    const outside = root.querySelector<HTMLInputElement>(
      ".p2d-palette .p2d-custom-color",
    ) as HTMLInputElement;
    for (const color of ["#0ca678", "#f783ac"]) fire(outside, color, "input", "change");
    const chips = [...more(inspector(), 0).querySelectorAll<HTMLButtonElement>(".p2d-color-chip")];
    expect(chips.map((c) => c.dataset.color)).toEqual(["#f783ac", "#0ca678"]);
    expect(more(inspector(), 0).querySelector<HTMLElement>(".p2d-color-recent")?.hidden).toBe(
      false,
    );
    (chips[1] as HTMLButtonElement).click();
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#0ca678");
    expect(custom().value).toBe("#0ca678");
  });

  it("is left out with customColor: false, and is disabled with the app", () => {
    const off = setup({ customColor: false });
    off.drawing.select([off.line]);
    expect(off.inspector().querySelector(".p2d-color-more")).toBeNull();
    expect(off.custom()).not.toBeNull();

    const on = setup();
    on.drawing.select([on.line]);
    on.app.disabled = true;
    expect(alphaOf(more(on.inspector(), 0)).matches(":disabled")).toBe(true);
  });
});

describe("the page app-inspector", () => {
  it("shows the details of the shape it selects, and a color picked there recolors the shape", async () => {
    openPage(html);
    await import("./main.ts");
    openLayers(document);
    const inspector = document.querySelector<HTMLFieldSetElement>(
      ".p2d-inspector",
    ) as HTMLFieldSetElement;
    expect(inspector.hidden).toBe(false);
    expect(inspector.querySelector("legend")?.textContent).toBe("Shape");
    inspector.querySelector<HTMLButtonElement>('.p2d-target[data-target="stroke"]')!.click();
    const checked = () => inspector.querySelector<HTMLInputElement>(".p2d-palette input:checked");
    expect(checked()?.value).toBe("#1c7ed6");
    inspector.querySelector<HTMLInputElement>('.p2d-palette [title="Green"] input')!.click();
    expect(checked()?.value).toBe("#2f9e44");
    await userEvent.click(document.querySelectorAll(".p2d-layer-name")[1] as Element);
    expect(inspector.querySelector("legend")?.textContent).toBe("Pen");
  });
});
// 時間を測るための一時的な行
