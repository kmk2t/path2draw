import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { fire, setup as setupInspector, typeInto } from "../../testing/app-inspector-fields.ts";
import { shapeOf } from "../../testing/shapes.ts";

const WORDS = {
  id: "words",
  d: "M0 0H60V24H0Z",
  text: { value: "abc", size: 20, family: "sans-serif" },
  style: { fillStyle: "#333" },
} as const;

function setup(options: DrawingAppOptions = {}) {
  const parts = setupInspector(options);
  const { drawing, line, rect, part } = parts;
  const twin = "twin";
  drawing.update([
    { id: twin, d: "M20 20L120 120", style: { strokeStyle: "#e03131", lineWidth: 5 } },
  ]);
  const legend = () => parts.inspector().querySelector("legend")?.textContent;
  const output = () => part<HTMLOutputElement>(".p2d-inspector > .p2d-inspector-row > output");
  const visible = (element: HTMLElement) => element.checkVisibility();
  return { ...parts, twin, legend, output, visible, both: [line, rect], same: [line, twin] };
}

describe("the details of several selected shapes", () => {
  it("says how many shapes are selected", () => {
    const { drawing, line, rect, twin, legend, inspector } = setup();
    drawing.select([line, rect]);
    expect(inspector().checkVisibility()).toBe(true);
    expect(legend()).toBe("2 shapes selected");
    drawing.select([line, rect, twin]);
    expect(legend()).toBe("3 shapes selected");
    drawing.select([twin]);
    expect(legend()).toBe("Line 2");
  });

  it("says it in Japanese with lang: ja", () => {
    const { drawing, both, legend } = setup({ lang: "ja" });
    drawing.select(both);
    expect(legend()).toBe("2 個の図形を選択中");
  });

  it("has the parts that one shape has, and what works for one alone is off", () => {
    const {
      drawing,
      both,
      target,
      none,
      width,
      opacity,
      styleDetails,
      geometry,
      details,
      visible,
      rect,
      inspector,
      textarea,
    } = setup();
    drawing.select(both);
    expect([target("stroke"), target("fill"), width(), opacity()].map(visible)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(visible(none().closest("label") as HTMLElement)).toBe(true);
    expect([styleDetails(), geometry(), details()].map(visible)).toEqual([true, true, true]);
    const fields = () =>
      [...inspector().querySelectorAll<HTMLInputElement>("input, select, textarea, button")].filter(
        (field) => !field.closest("[hidden], .p2d-points"),
      );
    const names = () => fields().map((field) => field.id || field.ariaLabel || field.type);
    const ofTwo = names();
    const offIn = (part: HTMLElement) =>
      [...part.querySelectorAll<HTMLInputElement>("input, textarea")].map((f) => f.disabled);
    expect(offIn(geometry())).toEqual([true, true, true, true, true, true]);
    expect(offIn(details())).toEqual([true]);
    expect(textarea().value).toBe("");
    drawing.select([rect]);
    expect(names()).toEqual(ofTwo);
    expect(offIn(geometry())).toEqual([false, false, false, false, false, false]);
    expect(textarea().disabled).toBe(false);
  });

  it("sets the dashes, the ends and the corners of every line with one Undo each", () => {
    const { drawing, both, line, rect, dash, dashText, radio, checkedOf } = setup();
    drawing.update([{ id: line, style: { strokeStyle: "#e03131", lineDash: [8, 4] } }]);
    drawing.update([WORDS]);
    drawing.select([...both, "words"]);
    expect([dash().value, dashText().value, dashText().placeholder]).toEqual(["", "", "Mixed"]);
    expect(checkedOf("lineCap")).toBe("butt");
    fire(dash(), "dotted", "change");
    const styles = () => [line, rect].map((id) => shapeOf(drawing, id)?.style);
    expect(styles().map((style) => style?.lineDash)).toEqual([
      [2, 4],
      [2, 4],
    ]);
    expect(dash().value).toBe("dotted");
    expect(shapeOf(drawing, "words")?.style.lineDash).toBeUndefined();
    radio("lineCap", "round").click();
    expect(styles().map((style) => style?.lineCap)).toEqual(["round", "round"]);
    drawing.undo();
    drawing.undo();
    expect(styles().map((style) => style?.lineDash)).toEqual([[8, 4], undefined]);
  });

  it("sets the size and the font of every selected text", () => {
    const { drawing, rect, inspector } = setup();
    drawing.update([WORDS, { ...WORDS, id: "big", transform: [2, 0, 0, 2, 0, 100] }]);
    drawing.select(["words", "big", rect]);
    const size = inspector().querySelector<HTMLInputElement>('[id$="-text-size"]')!;
    const font = inspector().querySelector<HTMLSelectElement>('[id$="-font"]')!;
    expect([size.value, size.placeholder, font.value]).toEqual(["", "Mixed", "sans-serif"]);
    fire(size, "60", "change");
    fire(font, "serif", "change");
    const texts = ["words", "big"].map((id) => shapeOf(drawing, id)?.text);
    expect(texts).toMatchObject([
      { size: 60, family: "serif" },
      { size: 30, family: "serif" },
    ]);
    expect(size.value).toBe("60");
  });

  it("shows the other parts again when one shape is selected", () => {
    const { drawing, both, rect, styleDetails, geometry, details, visible } = setup();
    drawing.select(both);
    drawing.select([rect]);
    expect([styleDetails(), geometry(), details()].map(visible)).toEqual([true, true, true]);
  });

  it("says Mixed for a width and an opacity the shapes do not share", () => {
    const { drawing, both, line, width, opacity, output } = setup();
    drawing.update([
      { id: line, style: { strokeStyle: "#e03131", lineWidth: 5, globalAlpha: 0.5 } },
    ]);
    drawing.select(both);
    expect(width().value).toBe("");
    expect(width().placeholder).toBe("Mixed");
    expect(output().value).toBe("Mixed");
    expect(opacity().getAttribute("aria-valuetext")).toBe("Mixed");
  });

  it.each(["light", "dark"] as const)(
    "writes Mixed in the color of the names of the fields, not the paler one of the browser: %s",
    (theme) => {
      const { drawing, both, width, dash } = setup({ theme });
      drawing.select(both);
      // "Width" over the field is the name of a part, in the color of the text; a field in a part
      // (the dashes) has a quiet name, and Mixed is as quiet
      const label = dash().parentElement?.firstElementChild as HTMLElement;
      const placeholder = getComputedStyle(width(), "::placeholder");
      expect(label.tagName).toBe("LABEL");
      expect([placeholder.color, placeholder.opacity]).toEqual([
        getComputedStyle(label).color,
        "1",
      ]);
    },
  );

  it("marks no color the shapes do not share", () => {
    const { drawing, both, target, picked } = setup();
    drawing.select(both);
    for (const kind of ["stroke", "fill"] as const) {
      target(kind).click();
      expect(picked()).toBeUndefined();
    }
  });

  it("shows the values the shapes share", () => {
    const { drawing, same, picked, width, opacity, output } = setup();
    drawing.select(same);
    expect(picked()).toBe("#e03131");
    expect([width().value, width().placeholder]).toEqual(["5", ""]);
    expect([opacity().value, output().value, opacity().getAttribute("aria-valuetext")]).toEqual([
      "100",
      "100%",
      "100%",
    ]);
  });

  it("shows a value again when a change makes the shapes share it", () => {
    const { drawing, both, rect, picked, width } = setup();
    drawing.select(both);
    expect(width().value).toBe("");
    drawing.update([
      { id: rect, style: { strokeStyle: "#e03131", fillStyle: "#ffd43b", lineWidth: 5 } },
    ]);
    expect(width().value).toBe("5");
    expect(width().placeholder).toBe("");
    expect(picked()).toBe("#e03131");
  });

  it("recolors the line of every selected shape with one Undo", () => {
    const { drawing, both, line, rect, target, custom, picked } = setup();
    drawing.select(both);
    target("stroke").click();
    fire(custom(), "#2f9e44", "change");
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#2f9e44");
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#2f9e44");
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("#ffd43b");
    expect(picked()).toBe("#2f9e44");
    drawing.undo();
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#e03131");
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#1c7ed6");
  });

  it("recolors the fill of every selected shape with one Undo", () => {
    const { drawing, rect, twin, target, custom } = setup();
    drawing.update([
      { id: twin, style: { strokeStyle: "#e03131", fillStyle: "#2f9e44", lineWidth: 5 } },
    ]);
    drawing.select([rect, twin]);
    target("fill").click();
    fire(custom(), "#f08c00", "change");
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("#f08c00");
    expect(shapeOf(drawing, twin)?.style.fillStyle).toBe("#f08c00");
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("#ffd43b");
    expect(shapeOf(drawing, twin)?.style.fillStyle).toBe("#2f9e44");
  });

  it("changes the width of every selected shape with one Undo", async () => {
    const { drawing, both, line, rect, width } = setup();
    drawing.select(both);
    await typeInto(width(), "9{Enter}");
    expect(shapeOf(drawing, line)?.style.lineWidth).toBe(9);
    expect(shapeOf(drawing, rect)?.style.lineWidth).toBe(9);
    expect(width().value).toBe("9");
    drawing.undo();
    expect(shapeOf(drawing, line)?.style.lineWidth).toBe(5);
    expect(shapeOf(drawing, rect)?.style.lineWidth).toBe(2);
  });

  it("changes the opacity of every selected shape with one Undo", () => {
    const { drawing, both, line, rect, opacity, output } = setup();
    drawing.select(both);
    fire(opacity(), "40", "input", "change");
    expect(shapeOf(drawing, line)?.style.globalAlpha).toBe(0.4);
    expect(shapeOf(drawing, rect)?.style.globalAlpha).toBe(0.4);
    expect(output().value).toBe("40%");
    drawing.undo();
    expect(shapeOf(drawing, line)?.style.globalAlpha).toBeUndefined();
    expect(shapeOf(drawing, rect)?.style.globalAlpha).toBeUndefined();
  });

  it("cannot take the line away with None while a shape would be left with no line and no fill", () => {
    const { drawing, both, target, none } = setup();
    drawing.select(both);
    target("stroke").click();
    expect(none().disabled).toBe(true);
    drawing.select([both[1] as string]);
    target("stroke").click();
    expect(none().disabled).toBe(false);
  });

  it("marks the None of the fill only when no selected shape has a fill", () => {
    const { drawing, both, line, rect, twin, target, none } = setup();
    const checked = () => {
      target("fill").click();
      return none().checked;
    };
    drawing.select(both);
    expect(checked()).toBe(false);
    drawing.select([line, twin]);
    expect(checked()).toBe(true);
    drawing.update([
      { id: twin, style: { strokeStyle: "#e03131", fillStyle: "#ffd43b", lineWidth: 5 } },
    ]);
    drawing.select([rect, twin]);
    expect(checked()).toBe(false);
  });
});
// 時間を測るための一時的な行
