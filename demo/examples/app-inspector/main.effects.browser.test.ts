import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { server, userEvent } from "vitest/browser";
import { fire, setup as setupInspector, typeInto } from "../../testing/app-inspector-fields.ts";
import { theme } from "../../testing/app-layers-mount.ts";
import { solidSrc } from "../../testing/pictures.ts";
import { shapeOf } from "../../testing/shapes.ts";
import { axeViolations } from "../../testing/ui.ts";

const NEW_SHADOW = {
  shadowColor: "#00000066",
  shadowBlur: 8,
  shadowOffsetX: 4,
  shadowOffsetY: 4,
};
const ALL_EFFECTS = { ...NEW_SHADOW, blur: 3 };

function setup(options: DrawingAppOptions = {}) {
  const parts = setupInspector(options);
  const { drawing, part, line, rect } = parts;
  drawing.update([
    {
      id: "photo",
      d: "M0 0H40V40H0Z",
      image: { src: solidSrc("#e03131"), width: 40, height: 40 },
      transform: [1, 0, 0, 1, 400, 100],
      style: {},
    },
    {
      id: "words",
      d: "M0 0H50V24H0Z",
      text: { value: "Hello", size: 20, family: "sans-serif" },
      transform: [1, 0, 0, 1, 400, 300],
      style: { fillStyle: "#1f2328" },
    },
  ]);
  const effects = () => part<HTMLDetailsElement>('.p2d-inspector details[data-section="effects"]');
  const field = (key: string) => effects().querySelector(`[id$="-${key}"]`) as HTMLInputElement;
  const on = () => effects().querySelector('input[type="checkbox"]') as HTMLInputElement;
  const color = () =>
    effects().querySelector(".p2d-color-field > input:not([type])") as HTMLInputElement;
  const reset = () =>
    effects().querySelector<HTMLButtonElement>(
      ".p2d-inspector-actions > button",
    ) as HTMLButtonElement;
  const open = (...ids: string[]) => {
    drawing.select(ids);
    effects().open = true;
  };
  const styleOf = (id: string) => shapeOf(drawing, id)?.style;
  const imageOf = (id: string) => shapeOf(drawing, id)?.image;
  return { ...parts, both: [line, rect], effects, field, on, color, reset, open, styleOf, imageOf };
}

const nameOf = (input: HTMLInputElement) =>
  (input.getAttribute("aria-labelledby")?.split(" ") ?? [])
    .map((id) => document.getElementById(id)?.textContent)
    .join(" ") || input.labels?.[0]?.textContent;

describe("the effects of the selected shape", () => {
  it("are a closed part between the dashes and the position, for lines, texts and images alike", () => {
    const { drawing, line, effects, styleDetails, geometry } = setup();
    for (const id of [line, "words", "photo"]) {
      drawing.select([id]);
      expect(effects().checkVisibility()).toBe(true);
      expect(effects().open).toBe(false);
    }
    expect(effects().querySelector("summary")?.textContent).toBe("Effects");
    expect(effects().previousElementSibling).toBe(styleDetails());
    expect(effects().nextElementSibling).toBe(geometry());
  });

  it("give a shape a shadow with On, and Off takes it away, each as one undo step", () => {
    const { drawing, rect, open, on, color, field, styleOf } = setup();
    open(rect);
    const before = styleOf(rect);
    expect(on().checked).toBe(false);
    const fields = [color(), field("shadowBlur"), field("shadowOffsetX"), field("shadowOffsetY")];
    expect(fields.map((input) => input.disabled)).toEqual([true, true, true, true]);
    // what a shadow that is not there cannot have is not shown at all
    expect(fields.map((input) => input.checkVisibility())).toEqual([false, false, false, false]);
    on().click();
    expect(styleOf(rect)).toEqual({ ...before, ...NEW_SHADOW });
    expect(fields.map((input) => input.disabled)).toEqual([false, false, false, false]);
    expect(fields.map((input) => input.checkVisibility())).toEqual([true, true, true, true]);
    expect(fields.map((input) => input.value)).toEqual(["#00000066", "8", "4", "4"]);
    on().click();
    expect(styleOf(rect)).toEqual(before);
    drawing.undo();
    expect(styleOf(rect)).toMatchObject(NEW_SHADOW);
    drawing.undo();
    expect(styleOf(rect)).toEqual(before);
    expect(on().checked).toBe(false);
  });

  it("bring back the shadow the shape had when it is turned on again", () => {
    const { drawing, rect, open, on, styleOf } = setup();
    const own = { shadowColor: "#ff0000", shadowBlur: 2, shadowOffsetX: -6 };
    drawing.update([{ id: rect, style: own }]);
    open(rect);
    on().click();
    expect(styleOf(rect)).not.toHaveProperty("shadowColor");
    on().click();
    expect(styleOf(rect)).toMatchObject(own);
    expect(styleOf(rect)).not.toHaveProperty("shadowOffsetY");
  });

  it("change the color, the blur and the offset of the shadow, each as one undo step", async () => {
    const { drawing, rect, open, color, field, styleOf } = setup();
    drawing.update([{ id: rect, style: NEW_SHADOW }]);
    open(rect);
    await typeInto(color(), "rgb(0 0 255 / .5){Enter}");
    expect(styleOf(rect)?.shadowColor).toBe("rgb(0 0 255 / .5)");
    drawing.undo();
    expect(styleOf(rect)?.shadowColor).toBe("#00000066");
    fire(field("shadowBlur"), "20", "input", "input", "change");
    expect(styleOf(rect)?.shadowBlur).toBe(20);
    drawing.undo();
    expect(styleOf(rect)?.shadowBlur).toBe(8);
    for (const key of ["shadowOffsetX", "shadowOffsetY"] as const) {
      await typeInto(field(key), "-2.5{Enter}");
      expect(styleOf(rect)?.[key]).toBe(-2.5);
      drawing.undo();
      expect(styleOf(rect)?.[key]).toBe(4);
      expect(field(key).value).toBe("4");
    }
    fire(field("shadowOffsetX"), "0", "change");
    expect(styleOf(rect)).not.toHaveProperty("shadowOffsetX");
  });

  it("write a slider only when it is let go, and show the value meanwhile", () => {
    const { drawing, rect, open, field, styleOf } = setup();
    open(rect);
    const blur = field("blur");
    fire(blur, "7", "input");
    expect(styleOf(rect)).not.toHaveProperty("blur");
    expect(blur.getAttribute("aria-valuetext")).toBe("7");
    fire(blur, "9", "input", "change");
    expect(styleOf(rect)?.blur).toBe(9);
    expect(blur.parentElement?.querySelector("output")?.value).toBe("9");
    drawing.undo();
    expect(styleOf(rect)).not.toHaveProperty("blur");
    expect(blur.value).toBe("0");
    drawing.redo();
    fire(blur, "0", "input", "change");
    expect(styleOf(rect)).not.toHaveProperty("blur");
  });

  it("show a blur that only code can give, past the end of the slider", () => {
    const { drawing, rect, open, field } = setup();
    drawing.update([{ id: rect, style: { blur: 120.5 } }]);
    open(rect);
    expect(field("blur").getAttribute("aria-valuetext")).toBe("120.5");
    expect(Number(field("blur").max)).toBeGreaterThanOrEqual(120.5);
  });

  it("have the colors of a picture while an image is selected", () => {
    const { rect, open, field } = setup();
    const keys = ["grayscale", "sepia", "brightness", "contrast"];
    const shown = () => keys.map((key) => field(key).checkVisibility());
    open("photo");
    expect(shown()).toEqual([true, true, true, true]);
    expect(keys.map((key) => field(key).getAttribute("aria-valuetext"))).toEqual([
      "0%",
      "0%",
      "100%",
      "100%",
    ]);
    open("photo", rect);
    expect(shown()).toEqual([true, true, true, true]);
    for (const ids of [[rect], ["words"]]) {
      open(...ids);
      expect(shown()).toEqual([false, false, false, false]);
    }
  });

  it("change the colors of a picture, each as one undo step, and keep the picture", () => {
    const { drawing, open, field, imageOf } = setup();
    open("photo");
    const before = imageOf("photo");
    for (const [key, percent, unchanged] of [
      ["grayscale", "100", "0"],
      ["sepia", "35", "0"],
      ["brightness", "150", "100"],
      ["contrast", "0", "100"],
    ] as const) {
      fire(field(key), percent, "input", "change");
      expect(imageOf("photo")).toEqual({ ...before, [key]: Number(percent) / 100 });
      drawing.undo();
      expect(imageOf("photo")).toEqual(before);
      expect(field(key).value).toBe(unchanged);
      drawing.redo();
      expect(field(key).value).toBe(percent);
      fire(field(key), unchanged, "input", "change");
      expect(Object.keys(imageOf("photo") ?? {})).toEqual(Object.keys(before ?? {}));
    }
  });

  it("are all taken away by Reset effects, in one undo step, also from several shapes", () => {
    const { drawing, line, rect, open, reset, styleOf, imageOf } = setup();
    const before = drawing.toJSON();
    const { image } = shapeOf(drawing, "photo") ?? {};
    if (!image) throw new Error("the photo has no image");
    drawing.update([
      { id: rect, style: ALL_EFFECTS },
      { id: "photo", style: ALL_EFFECTS, image: { ...image, grayscale: 1, contrast: 0.5 } },
    ]);
    const withEffects = drawing.toJSON();
    open("photo");
    reset().click();
    expect(styleOf("photo")).toEqual({});
    expect(imageOf("photo")).toEqual(image);
    drawing.undo();
    expect(drawing.toJSON()).toEqual(withEffects);
    open(line, rect, "photo");
    reset().click();
    expect(drawing.toJSON()).toEqual(before);
    reset().click();
    drawing.undo();
    expect(drawing.toJSON()).toEqual(withEffects);
  });
});

describe("the effects of several selected shapes", () => {
  it("are written to every shape in one undo step, and say Mixed where they differ", () => {
    const { drawing, line, rect, both, open, on, field, styleOf } = setup();
    drawing.update([{ id: rect, style: { ...NEW_SHADOW, blur: 2 } }]);
    open(...both);
    expect(on().indeterminate).toBe(true);
    expect(field("blur").getAttribute("aria-valuetext")).toBe("Mixed");
    expect([field("shadowOffsetX").value, field("shadowOffsetX").placeholder]).toEqual([
      "",
      "Mixed",
    ]);
    fire(field("blur"), "5", "input", "change");
    expect(both.map((id) => styleOf(id)?.blur)).toEqual([5, 5]);
    drawing.undo();
    expect(both.map((id) => styleOf(id)?.blur)).toEqual([undefined, 2]);
    fire(field("shadowOffsetX"), "10", "change");
    expect(styleOf(line)).toMatchObject({ ...NEW_SHADOW, shadowOffsetX: 10 });
    expect(styleOf(rect)).toMatchObject({ ...NEW_SHADOW, shadowOffsetX: 10 });
    expect(on().indeterminate).toBe(false);
    drawing.undo();
    expect(styleOf(line)).not.toHaveProperty("shadowColor");
  });
});

describe("the effects without a mouse", () => {
  it("can all be changed with the keyboard alone", async () => {
    const { drawing, effects, on, field, reset, styleOf, imageOf } = setup();
    drawing.select(["photo"]);
    effects().querySelector("summary")?.focus();
    await userEvent.keyboard("{Enter}");
    expect(effects().open).toBe(true);
    on().focus();
    await userEvent.keyboard(" ");
    expect(styleOf("photo")).toEqual(NEW_SHADOW);
    for (const [key, read] of [
      ["shadowBlur", () => styleOf("photo")?.shadowBlur],
      ["blur", () => styleOf("photo")?.blur],
      ["grayscale", () => imageOf("photo")?.grayscale],
    ] as const) {
      const before = read() ?? 0;
      field(key).focus();
      await userEvent.keyboard("{ArrowRight}");
      expect(read(), key).toBeGreaterThan(before);
      expect(document.activeElement).toBe(field(key));
    }
    reset().focus();
    await userEvent.keyboard("{Enter}");
    expect(styleOf("photo")).toEqual({});
    expect(document.activeElement).toBe(reset());
  });

  it("have names that tell the two blurs apart, in English and Japanese", () => {
    for (const [lang, names] of [
      ["en", ["Shadow Blur", "Shadow X", "Shadow Y", "Blur"]],
      ["ja", ["影 ぼかし", "影 X", "影 Y", "ぼかし"]],
    ] as const) {
      const { rect, open, field, app } = setup({ lang });
      open(rect);
      const keys = ["shadowBlur", "shadowOffsetX", "shadowOffsetY", "blur"];
      expect(keys.map((key) => nameOf(field(key)))).toEqual(names);
      app.destroy();
    }
  });
});

describe("the effects and axe-core", () => {
  const cases = [
    ["light", "en"],
    ["dark", "ja"],
    ...(server.browser === "chromium"
      ? ([
          ["light", "ja"],
          ["dark", "en"],
        ] as const)
      : []),
  ] as const;
  it.each(cases)("find no accessibility problems, on and off, %s, %s", async (name, lang) => {
    const { app, container, open, on, rect } = setup({ theme: name, lang });
    theme(container, name);
    open("photo");
    expect(await axeViolations(container)).toEqual([]);
    on().click();
    expect(await axeViolations(container)).toEqual([]);
    open("photo", rect);
    app.disabled = true;
    expect(await axeViolations(container)).toEqual([]);
  });
});
// 時間を測るための一時的な行
