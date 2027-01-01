import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { errorOf, setup, typeInto } from "../../testing/app-inspector-fields.ts";
import { shapeOf } from "../../testing/shapes.ts";

describe("the style details of the selected shape", () => {
  const opened = () => {
    const t = setup();
    t.drawing.select([t.rect]);
    t.styleDetails().open = true;
    return t;
  };

  it("is a closed details without a heading, between the opacity and the path data", () => {
    const { drawing, rect, styleDetails, details } = setup();
    drawing.select([rect]);
    expect(styleDetails().open).toBe(false);
    expect(styleDetails().querySelector("summary")?.textContent).toBe("Dashes and corners");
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
      expect(shapeOf(drawing, rect)?.style.lineDash).toEqual(dashes);
      expect(dashText().value).toBe(dashes.join(", "));
      expect(drawing.toSVG()).toContain(`stroke-dasharray="${dashes.join(" ")}"`);
      drawing.undo();
      expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("lineDash");
      expect(dash().value).toBe("solid");
    }
    await userEvent.selectOptions(dash(), "dashed");
    await userEvent.clear(numberOf("lineDashOffset"));
    numberOf("lineDashOffset").value = "3";
    numberOf("lineDashOffset").dispatchEvent(new Event("change"));
    expect(shapeOf(drawing, rect)?.style.lineDashOffset).toBe(3);
    await userEvent.selectOptions(dash(), "solid");
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("lineDash");
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("lineDashOffset");
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style).toMatchObject({ lineDash: [8, 4], lineDashOffset: 3 });
  });

  it("shows a field that goes with another choice only while it does something", () => {
    const { drawing, rect, dashText, numberOf } = opened();
    const shown = () =>
      [dashText(), numberOf("lineDashOffset"), numberOf("miterLimit")].map((field) =>
        field.checkVisibility(),
      );
    // solid, with sharp corners: no lengths of dashes and no shift, but the sharpness limit
    expect(shown()).toEqual([false, false, true]);
    drawing.update([{ id: rect, style: { lineDash: [8, 4], lineJoin: "round" } }]);
    expect(shown()).toEqual([true, true, false]);
    // The name of a field goes with its field
    expect(numberOf("miterLimit").labels?.[0]?.checkVisibility()).toBe(false);
  });

  it("moves the focus to the numbers on Custom, and changes nothing until they are typed", async () => {
    const { drawing, rect, dash, dashText } = opened();
    const before = drawing.toJSON();
    await userEvent.selectOptions(dash(), "custom");
    expect(document.activeElement === dashText() || dashText().matches(":focus")).toBe(true);
    expect(drawing.toJSON()).toEqual(before);
    await typeInto(dashText(), "6 3{Enter}");
    expect(shapeOf(drawing, rect)?.style.lineDash).toEqual([6, 3]);
    expect(dash().value).toBe("custom");
    expect(dashText().value).toBe("6, 3");
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("lineDash");
    // A solid line has no lengths to show: the field is there again once Custom is chosen
    expect([dash().value, dashText().checkVisibility()]).toEqual(["solid", false]);
    await userEvent.selectOptions(dash(), "custom");
    expect(dashText().checkVisibility()).toBe(true);
    await typeInto(dashText(), "2,1, 4{Enter}");
    expect(shapeOf(drawing, rect)?.style.lineDash).toEqual([2, 1, 4]);
    await typeInto(dashText(), "{Enter}");
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("lineDash");
  });

  it("says what is wrong with numbers that are not 0 or more, and leaves the shape as it is", async () => {
    const { drawing, dash, dashText } = opened();
    const before = drawing.toJSON();
    await userEvent.selectOptions(dash(), "custom");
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
    drawing.update([{ id: rect, style: { lineDash: [8, 4] } }]);
    const input = numberOf("lineDashOffset");
    expect(input.disabled).toBe(false);
    input.value = "-2.5";
    input.dispatchEvent(new Event("change"));
    expect(shapeOf(drawing, rect)?.style.lineDashOffset).toBe(-2.5);
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("lineDashOffset");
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
        expect(shapeOf(drawing, rect)?.style[key]).toBe(value);
        expect(checkedOf(key)).toBe(value);
        expect(drawing.toSVG()).toContain(
          `stroke-${key === "lineCap" ? "linecap" : "linejoin"}="${value}"`,
        );
        drawing.undo();
        expect(shapeOf(drawing, rect)?.style).not.toHaveProperty(key);
        expect(checkedOf(key)).toBe(key === "lineCap" ? "butt" : "miter");
      }
    }
  });

  it("gives the miter limit only to sharp corners, and puts back a value that is 0 or less", () => {
    const { drawing, rect, numberOf, radio } = opened();
    const input = numberOf("miterLimit");
    input.value = "4";
    input.dispatchEvent(new Event("change"));
    expect(shapeOf(drawing, rect)?.style.miterLimit).toBe(4);
    for (const wrong of ["0", "-3", "", "1e999"]) {
      input.value = wrong;
      input.dispatchEvent(new Event("change"));
      expect(input.value).toBe("4");
      expect(shapeOf(drawing, rect)?.style.miterLimit).toBe(4);
    }
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("miterLimit");
    radio("lineJoin", "round").click();
    expect(input.disabled).toBe(true);
    radio("lineJoin", "miter").click();
    expect(input.disabled).toBe(false);
  });

  it("sets the fill rule, which is off for a shape without a fill", () => {
    const { drawing, rect, line, radio, checkedOf } = opened();
    radio("fillRule", "evenodd").click();
    expect(shapeOf(drawing, rect)?.style.fillRule).toBe("evenodd");
    expect(drawing.toSVG()).toContain('fill-rule="evenodd"');
    drawing.undo();
    expect(shapeOf(drawing, rect)?.style).not.toHaveProperty("fillRule");
    expect(checkedOf("fillRule")).toBe("nonzero");
    drawing.select([line]);
    expect(radio("fillRule", "evenodd").disabled).toBe(true);
    expect(radio("fillRule", "nonzero").disabled).toBe(true);
    expect(radio("lineCap", "round").disabled).toBe(false);
  });

  it("turns off everything about the line when there is no line, and the fill rule stays", () => {
    const { drawing, rect, dash, dashText, numberOf, radio } = opened();
    drawing.update([{ id: rect, style: { lineDash: [8, 4], strokeStyle: undefined } }]);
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
    drawing.update([{ id: rect, style: { strokeStyle: "#1c7ed6" } }]);
    expect(dash().disabled).toBe(false);
    expect(numberOf("lineDashOffset").disabled).toBe(false);
  });

  it("is disabled with the app", () => {
    const { app, styleDetails } = opened();
    app.disabled = true;
    expect(styleDetails().closest("fieldset")?.disabled).toBe(true);
  });
});
// 時間を測るための一時的な行
