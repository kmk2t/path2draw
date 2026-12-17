import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { fire, setup as setupInspector, typeInto } from "../../testing/app-inspector-fields.ts";
import { shapeOf } from "../../testing/shapes.ts";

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

  it("shows the line color, the fill, the width and the opacity, and hides the other parts", () => {
    const {
      drawing,
      both,
      swatch,
      none,
      width,
      opacity,
      styleDetails,
      geometry,
      details,
      visible,
    } = setup();
    drawing.select(both);
    const colorRows = [swatch(0), swatch(1)].map(
      (s) => s.closest(".p2d-inspector-row") as HTMLElement,
    );
    expect([...colorRows, width(), opacity()].map(visible)).toEqual([true, true, true, true]);
    expect(visible(none())).toBe(true);
    expect([styleDetails(), geometry(), details()].map(visible)).toEqual([false, false, false]);
    expect(styleDetails().hidden).toBe(true);
    expect(geometry().hidden).toBe(true);
    expect(details().hidden).toBe(true);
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
    "writes Mixed in the color of the labels, not the paler one of the browser: %s",
    (theme) => {
      const { drawing, both, width } = setup({ theme });
      drawing.select(both);
      const label = width().parentElement?.firstElementChild as HTMLElement;
      const placeholder = getComputedStyle(width(), "::placeholder");
      expect(label).not.toBe(width());
      expect([placeholder.color, placeholder.opacity]).toEqual([
        getComputedStyle(label).color,
        "1",
      ]);
    },
  );

  it("shows a color the shapes do not share as the color of the first shape that has one, in the swatch and in the field alike", () => {
    const { drawing, both, swatch, text } = setup();
    drawing.select(both);
    expect([swatch(0).value, text(0).value, text(0).placeholder]).toEqual([
      "#e03131",
      "#e03131",
      "",
    ]);
    expect([swatch(1).value, text(1).value, text(1).placeholder]).toEqual([
      "#ffd43b",
      "#ffd43b",
      "",
    ]);
  });

  it("Enter in the field of a color the shapes do not share gives the shown color to all of them, with one Undo", async () => {
    const { drawing, both, line, rect, text } = setup();
    drawing.select(both);
    text(0).focus();
    await userEvent.keyboard("{Enter}");
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#e03131");
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#e03131");
    expect(drawing.canUndo).toBe(true);
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#1c7ed6");
  });

  it("Enter in the field of a color every shape has writes nothing", async () => {
    const { drawing, same, text } = setup();
    drawing.select(same);
    const before = drawing.toJSON();
    let changes = 0;
    drawing.onChange((change) => {
      if (Object.keys(change.shapes).length > 0) changes++;
    });
    text(0).focus();
    await userEvent.keyboard("{Enter}");
    expect(changes).toBe(0);
    expect(drawing.toJSON()).toEqual(before);
  });

  it("shows the values the shapes share", () => {
    const { drawing, same, swatch, text, width, opacity, output } = setup();
    drawing.select(same);
    expect([swatch(0).value, text(0).value, text(0).placeholder]).toEqual([
      "#e03131",
      "#e03131",
      "",
    ]);
    expect([width().value, width().placeholder]).toEqual(["5", ""]);
    expect([opacity().value, output().value, opacity().getAttribute("aria-valuetext")]).toEqual([
      "100",
      "100%",
      "100%",
    ]);
  });

  it("shows a value again when a change makes the shapes share it", () => {
    const { drawing, both, rect, text, width } = setup();
    drawing.select(both);
    expect(width().value).toBe("");
    drawing.update([
      { id: rect, style: { strokeStyle: "#e03131", fillStyle: "#ffd43b", lineWidth: 5 } },
    ]);
    expect(width().value).toBe("5");
    expect(width().placeholder).toBe("");
    expect(text(0).value).toBe("#e03131");
  });

  it("recolors the line of every selected shape with one Undo", () => {
    const { drawing, both, line, rect, swatch, text } = setup();
    drawing.select(both);
    fire(swatch(0), "#2f9e44", "change");
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#2f9e44");
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#2f9e44");
    expect(shapeOf(drawing, rect)?.style.fillStyle).toBe("#ffd43b");
    expect(text(0).value).toBe("#2f9e44");
    drawing.undo();
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#e03131");
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#1c7ed6");
  });

  it("takes a color typed in the field for every selected shape, with one Undo", async () => {
    const { drawing, both, line, rect, text } = setup();
    drawing.select(both);
    await typeInto(text(0), "rebeccapurple{Enter}");
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("rebeccapurple");
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("rebeccapurple");
    drawing.undo();
    expect(shapeOf(drawing, line)?.style.strokeStyle).toBe("#e03131");
    expect(shapeOf(drawing, rect)?.style.strokeStyle).toBe("#1c7ed6");
  });

  it("recolors the fill of every selected shape with one Undo", () => {
    const { drawing, rect, twin, swatch } = setup();
    drawing.update([
      { id: twin, style: { strokeStyle: "#e03131", fillStyle: "#2f9e44", lineWidth: 5 } },
    ]);
    drawing.select([rect, twin]);
    fire(swatch(1), "#f08c00", "change");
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
    const { drawing, both, noneOf } = setup();
    drawing.select(both);
    expect(noneOf(0).disabled).toBe(true);
    drawing.select([both[1] as string]);
    expect(noneOf(0).disabled).toBe(false);
  });

  it("shows the None of the fill as indeterminate when only some shapes have a fill", () => {
    const { drawing, both, line, rect, twin, noneOf } = setup();
    drawing.select(both);
    expect([noneOf(1).checked, noneOf(1).indeterminate]).toEqual([false, true]);
    drawing.select([line, twin]);
    expect([noneOf(1).checked, noneOf(1).indeterminate]).toEqual([true, false]);
    drawing.update([
      { id: twin, style: { strokeStyle: "#e03131", fillStyle: "#ffd43b", lineWidth: 5 } },
    ]);
    drawing.select([rect, twin]);
    expect([noneOf(1).checked, noneOf(1).indeterminate]).toEqual([false, false]);
  });
});
