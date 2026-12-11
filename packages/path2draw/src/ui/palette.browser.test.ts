// colocation-ignore: the swatches and the details of a color are drawn and sized with the app's stylesheet
import "./style.css";
import { describe, expect, it } from "vitest";
import { server, userEvent } from "vitest/browser";
import { axeViolations, box, drag, later, setupDrawing } from "../../testing/ui.ts";
// colocation-ignore: the palette recolors the shapes of a real drawing, through the editor
import { draw } from "../index.ts";
// colocation-ignore: the palette shows and sets the colors of a real editor
import { createEditor, type EditorOptions } from "./editor.ts";
import { mountPalette } from "./palette.ts";
// colocation-ignore: the editor needs the real tools to switch to the tool that paints and draw the next line
import { allTools } from "./tools.ts";

const RED = "#e03131";
const BLUE = "#1c7ed6";
const PURPLE = "#7048e8";
const LINE: [number, number][] = [
  [100, 100],
  [200, 150],
  [300, 300],
];

function setup(
  options: Partial<EditorOptions> = {},
  partOptions: Parameters<typeof mountPalette>[2] = {},
) {
  const { canvas, drawing } = setupDrawing(draw);
  const editor = createEditor(drawing, { tools: allTools(), ...options });
  const container = box();
  const palette = mountPalette(container, editor, partOptions);
  later(() => {
    palette.destroy();
    editor.destroy();
  });
  const swatch = (name: string) =>
    palette.element.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
  const face = (radio: HTMLInputElement) =>
    radio.parentElement!.querySelector<HTMLElement>(".p2d-chip-face")!;
  const checked = (part: { element: HTMLElement }) =>
    [...part.element.querySelectorAll<HTMLInputElement>("input[type=radio]")]
      .filter((r) => r.checked)
      .map((r) => r.getAttribute("aria-label"));
  const custom = () => palette.element.querySelector<HTMLInputElement>("input[type=color]");
  const lastStyle = () => {
    const path = drawing.paths.at(-1);
    return path && drawing.get(path)?.style;
  };
  return {
    canvas,
    drawing,
    editor,
    container,
    palette,
    swatch,
    face,
    checked,
    custom,
    lastStyle,
  };
}

describe("mountPalette", () => {
  it("adds a group named Color to the container, with one round swatch for each color of the editor", () => {
    const { container, palette, swatch, face, checked } = setup();
    expect(palette.element.parentElement).toBe(container);
    expect(palette.element.tagName).toBe("FIELDSET");
    expect(palette.element.querySelector("legend")?.textContent).toBe("Color");
    const radios = [...palette.element.querySelectorAll<HTMLInputElement>("input[type=radio]")];
    expect(radios.map((r) => r.getAttribute("aria-label"))).toEqual([
      "Black",
      "Red",
      "Orange",
      "Green",
      "Blue",
    ]);
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
    expect(face(swatch("Red")).style.getPropertyValue("--p2d-swatch")).toBe(RED);
    expect(getComputedStyle(face(swatch("Red")), "::before").backgroundImage).toContain(
      "rgb(224, 49, 49)",
    );
    expect(checked(palette)).toEqual(["Black"]);
    expect(palette.element.querySelector("input[type=color]")).toBeNull();
  });

  it("makes the next line the color that is pressed", async () => {
    const { canvas, editor, swatch, face, checked, palette, lastStyle } = setup();

    await userEvent.click(face(swatch("Red")));

    expect(editor.color).toBe(RED);
    expect(checked(palette)).toEqual(["Red"]);
    drag(canvas, LINE);
    expect(lastStyle()).toMatchObject({ strokeStyle: RED });
  });

  it("recolors only the selected shape, and keeps the current color", async () => {
    const { drawing, editor, swatch, face, checked, palette } = setup({ tool: "move" });
    const other = drawing.add("M10 10L50 50", { strokeStyle: BLUE, lineWidth: 5 });
    const shape = drawing.add("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    drawing.select(shape);

    await userEvent.click(face(swatch("Red")));

    expect(drawing.get(shape)?.style.strokeStyle).toBe(RED);
    expect(drawing.get(other)?.style.strokeStyle).toBe(BLUE);
    expect(editor.color).toBe("#1f2328");
    expect(checked(palette)).toEqual(["Red"]);
    expect(editor.tool).toBe("move");
  });

  it("marks the color of the selected shape, and the color of the next shape when none is selected", () => {
    const { drawing, editor, checked, palette } = setup({ tool: "move" });
    const red = drawing.add("M10 10L50 50", { strokeStyle: RED, lineWidth: 5 });
    const blue = drawing.add("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    expect(checked(palette)).toEqual(["Black"]);

    drawing.select(red);
    expect(checked(palette)).toEqual(["Red"]);
    drawing.select(blue);
    expect(checked(palette)).toEqual(["Blue"]);
    drawing.select(null);
    expect(checked(palette)).toEqual(["Black"]);
    expect(editor.color).toBe("#1f2328");
  });

  it("marks no color for a selected shape whose color is not in the list, and the color input if it has one", () => {
    const { drawing, checked, palette, custom } = setup({ tool: "move" }, { custom: true });
    const shape = drawing.add("M100 100L300 300", { strokeStyle: PURPLE, lineWidth: 5 });
    drawing.select(shape);
    expect(checked(palette)).toEqual([]);
    expect(custom()!.dataset.current).toBe("true");
    expect(custom()!.value).toBe(PURPLE);

    drawing.select(null);
    expect(checked(palette)).toEqual(["Black"]);
    expect(custom()!.dataset.current).toBe("false");
  });

  it("marks nothing for a selected shape that has no stroke color", () => {
    const { drawing, checked, palette, custom } = setup({ tool: "move" }, { custom: true });
    drawing.select(drawing.add("M10 10L50 10L50 50Z", { fillStyle: RED }));
    expect(checked(palette)).toEqual([]);
    expect(custom()!.dataset.current).toBe("false");
  });

  it("recolors the selected shape again when the color that is already current is pressed", async () => {
    const { drawing, swatch, face } = setup({ tool: "move" });
    const shape = drawing.add("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    drawing.select(shape);

    await userEvent.click(face(swatch("Black")));

    expect(drawing.get(shape)?.style.strokeStyle).toBe("#1f2328");
  });

  it("switches back to the pen when a color is pressed with a tool that does not paint", async () => {
    const { editor, swatch, face } = setup({ tool: "eraser" });

    await userEvent.click(face(swatch("Green")));

    expect(editor.tool).toBe("pen");
    expect(editor.color).toBe("#2f9e44");
  });

  it("follows the editor, and checks no swatch for a color that is not in the list", () => {
    const { editor, checked, palette } = setup();
    editor.setColor(BLUE);
    expect(checked(palette)).toEqual(["Blue"]);
    editor.setColor(PURPLE);
    expect(checked(palette)).toEqual([]);
    editor.setColor("#E03131");
    expect(checked(palette)).toEqual(["Red"]);
  });

  it("moves between the swatches with the arrow keys", async () => {
    const { editor, swatch } = setup();
    swatch("Black").focus();

    await userEvent.keyboard("{ArrowRight}");

    expect(document.activeElement).toBe(swatch("Red"));
    expect(editor.color).toBe(RED);
  });

  it("takes the names and the colors of the editor, and the names of its words", () => {
    const named = setup({ colors: ["#000", { value: "#f00", label: "Signal" }] });
    expect(
      [...named.palette.element.querySelectorAll("input")].map((r) => r.getAttribute("aria-label")),
    ).toEqual(["#000", "Signal"]);

    const ja = setup({ lang: "ja" }, { custom: true });
    expect(ja.palette.element.querySelector("legend")?.textContent).toBe("色");
    expect(ja.swatch("赤").value).toBe(RED);
    expect(ja.custom()?.getAttribute("aria-label")).toBe("好きな色");

    const words = setup({ labels: { red: "Rouge", colors: "Couleur" } });
    expect(words.palette.element.querySelector("legend")?.textContent).toBe("Couleur");
    expect(words.swatch("Rouge")).not.toBeNull();
  });

  it("adds a color input with `custom`, and any color it gives becomes the color", () => {
    const { canvas, editor, custom, checked, palette, lastStyle } = setup({}, { custom: true });
    const input = custom()!;
    expect(input.getAttribute("aria-label")).toBe("Custom color");
    expect(input.dataset.current).toBe("false");

    input.value = PURPLE;
    input.dispatchEvent(new Event("input", { bubbles: true }));

    expect(editor.color).toBe(PURPLE);
    expect(checked(palette)).toEqual([]);
    expect(input.dataset.current).toBe("true");
    drag(canvas, LINE);
    expect(lastStyle()).toMatchObject({ strokeStyle: PURPLE });
    editor.setColor(RED);
    expect(checked(palette)).toEqual(["Red"]);
    expect(input.dataset.current).toBe("false");
    expect(input.value).toBe(PURPLE);
  });

  it("shows the color input in a color of its own until the color is not in the list", () => {
    const { editor, custom } = setup({}, { custom: true });
    const input = custom()!;
    expect(input.value).not.toBe(editor.color);
    editor.setColor("#0ca678");
    expect(input.value).toBe("#0ca678");
  });

  it("recolors the selected shape from the color input once, when the picker gives its color: one step of Undo", () => {
    const { drawing, editor, custom } = setup({ tool: "move" }, { custom: true });
    const shape = drawing.add("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    drawing.select(shape);
    const input = custom()!;

    for (const passed of ["#111111", "#222222", PURPLE]) {
      input.value = passed;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    expect(drawing.get(shape)?.style.strokeStyle).toBe(BLUE);
    input.dispatchEvent(new Event("change", { bubbles: true }));

    expect(drawing.get(shape)?.style.strokeStyle).toBe(PURPLE);
    expect(editor.color).toBe("#1f2328");
    drawing.undo();
    expect(drawing.get(shape)?.style.strokeStyle).toBe(BLUE);
  });

  it("shows the color input as a swatch of its color with a rainbow ring, which a press opens", async () => {
    const { editor, custom, face } = setup({}, { custom: true });
    const input = custom()!;
    const swatch = face(input);
    expect(swatch.style.getPropertyValue("--p2d-swatch")).toBe(PURPLE);
    expect(getComputedStyle(swatch, "::before").backgroundImage).toContain("conic-gradient");
    expect(input.getAttribute("aria-current")).toBeNull();
    let opened = 0;
    input.addEventListener("click", (event) => {
      opened++;
      event.preventDefault();
    });

    await userEvent.click(swatch);
    expect(opened).toBe(1);

    input.blur();
    editor.setColor("#0ca678");
    expect(swatch.style.getPropertyValue("--p2d-swatch")).toBe("#0ca678");
    expect(input.getAttribute("aria-current")).toBe("true");
    expect(getComputedStyle(swatch).borderTopColor).toBe("rgb(25, 113, 194)");
  });

  it("is disabled while the editor is", async () => {
    const { editor, palette, swatch, face, custom } = setup({}, { custom: true });
    editor.disabled = true;

    expect((palette.element as HTMLFieldSetElement).disabled).toBe(true);
    expect(swatch("Red").matches(":disabled")).toBe(true);
    expect(custom()?.matches(":disabled")).toBe(true);
    await userEvent.click(face(swatch("Red")), { force: true });
    expect(editor.color).toBe("#1f2328");

    editor.disabled = false;
    expect((palette.element as HTMLFieldSetElement).disabled).toBe(false);
    expect(swatch("Red").matches(":disabled")).toBe(false);
  });

  it("gives each palette its own radio group, and stops following the editor on destroy", () => {
    const { drawing } = setupDrawing(draw);
    const editor = createEditor(drawing, { tools: allTools() });
    const one = mountPalette(box(), editor);
    const two = mountPalette(box(), editor);
    later(() => {
      two.destroy();
      editor.destroy();
    });
    expect(one.element.querySelector("input")?.name).not.toBe(
      two.element.querySelector("input")?.name,
    );
    one.destroy();
    expect(one.element.isConnected).toBe(false);
    editor.setColor(RED);
    expect(
      one.element.querySelector<HTMLInputElement>("input:checked")?.getAttribute("aria-label"),
    ).toBe("Black");
    expect(
      two.element.querySelector<HTMLInputElement>("input:checked")?.getAttribute("aria-label"),
    ).toBe("Red");
  });

  it("has no accessibility problems that axe-core finds, light or dark, enabled or disabled", async () => {
    for (const theme of ["light", "dark"]) {
      const { editor, container } = setup({}, { custom: true });
      container.dataset.p2dTheme = theme;
      container.style.background = theme === "dark" ? "#15171a" : "#ffffff";
      expect(await axeViolations(container)).toEqual([]);
      editor.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
    }
  });

  describe("fill: true target toggle", () => {
    const targetBtn = (palette: { element: HTMLElement }, kind: "stroke" | "fill") =>
      palette.element.querySelector<HTMLButtonElement>(`.p2d-target[data-target="${kind}"]`)!;

    it("starts on Line target, switches to Fill with None swatch at start, and supports arrow keys", async () => {
      const { palette, swatch, custom } = setup({}, { custom: true, fill: true });
      const strokeBtn = targetBtn(palette, "stroke");
      const fillBtn = targetBtn(palette, "fill");

      expect(strokeBtn.getAttribute("aria-checked")).toBe("true");
      expect(fillBtn.getAttribute("aria-checked")).toBe("false");
      expect(palette.element.querySelector(".p2d-chip-none")).toBeNull();

      fillBtn.focus();
      await userEvent.click(fillBtn);
      expect(strokeBtn.getAttribute("aria-checked")).toBe("false");
      expect(fillBtn.getAttribute("aria-checked")).toBe("true");
      const none = swatch("None");
      expect(none).not.toBeNull();
      expect(none.checked).toBe(true);
      expect(custom()).not.toBeNull();

      fillBtn.focus();
      await userEvent.keyboard("{ArrowLeft}");
      expect(document.activeElement).toBe(strokeBtn);
      expect(strokeBtn.getAttribute("aria-checked")).toBe("true");
      expect(palette.element.querySelector(".p2d-chip-none")).toBeNull();
    });

    it("applies fill color before drawing shapes and clears it with None", async () => {
      const { canvas, editor, palette, swatch, face, lastStyle } = setup(
        { tool: "rect" },
        { custom: true, fill: true },
      );
      await userEvent.click(targetBtn(palette, "fill"));
      await userEvent.click(face(swatch("Red")));

      expect(editor.fill).toBe(RED);
      drag(canvas, [
        [80, 80],
        [200, 180],
      ]);
      expect(lastStyle()).toMatchObject({ strokeStyle: "#1f2328", fillStyle: RED });

      await userEvent.click(face(swatch("None")));
      expect(editor.fill).toBeNull();
      drag(canvas, [
        [220, 80],
        [320, 180],
      ]);
      expect(lastStyle()?.fillStyle).toBeUndefined();
    });

    it("updates selected shape fill in one undo step (including custom color on change)", async () => {
      const { drawing, editor, palette, swatch, face, custom } = setup(
        { tool: "move" },
        { custom: true, fill: true },
      );
      const shape = drawing.add("M50 50L150 50L150 150L50 150Z", {
        strokeStyle: BLUE,
        lineWidth: 4,
      });
      drawing.select(shape);

      await userEvent.click(targetBtn(palette, "fill"));
      await userEvent.click(face(swatch("Red")));
      expect(drawing.get(shape)?.style.fillStyle).toBe(RED);
      expect(editor.fill).toBeNull();

      const input = custom()!;
      input.value = "#111111";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      expect(drawing.get(shape)?.style.fillStyle).toBe(RED);
      input.value = PURPLE;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      expect(drawing.get(shape)?.style.fillStyle).toBe(PURPLE);

      drawing.undo();
      expect(drawing.get(shape)?.style.fillStyle).toBe(RED);

      await userEvent.click(face(swatch("None")));
      expect(drawing.get(shape)?.style.fillStyle).toBeUndefined();
      drawing.undo();
      expect(drawing.get(shape)?.style.fillStyle).toBe(RED);
    });

    it("disables None swatch in fill mode when selected shape has no stroke, and disables all controls when editor is disabled", async () => {
      const { drawing, editor, palette, swatch, custom } = setup(
        { tool: "move" },
        { custom: true, fill: true },
      );
      const fillOnly = drawing.add("M20 20L80 20L80 80Z", { fillStyle: RED });
      drawing.select(fillOnly);

      await userEvent.click(targetBtn(palette, "fill"));
      expect(swatch("None").matches(":disabled")).toBe(true);
      expect(swatch("Red").matches(":disabled")).toBe(false);

      editor.disabled = true;
      expect(targetBtn(palette, "stroke").matches(":disabled")).toBe(true);
      expect(targetBtn(palette, "fill").matches(":disabled")).toBe(true);
      expect(swatch("None").matches(":disabled")).toBe(true);
      expect(swatch("Red").matches(":disabled")).toBe(true);
      expect(custom()?.matches(":disabled")).toBe(true);
    });

    it("has no axe-core violations in fill mode (light and dark)", async () => {
      for (const theme of ["light", "dark"]) {
        const { container, palette } = setup({}, { custom: true, fill: true });
        container.dataset.p2dTheme = theme;
        container.style.background = theme === "dark" ? "#15171a" : "#ffffff";
        await userEvent.click(targetBtn(palette, "fill"));
        expect(await axeViolations(container)).toEqual([]);
      }
    });
  });
});

describe("the details of a color in the palette", () => {
  const MORE = ".p2d-color-more";

  function details(options: Partial<EditorOptions> = {}, fill = true) {
    const made = setup(options, { custom: true, fill });
    const more = made.palette.element.querySelector<HTMLDetailsElement>(MORE)!;
    const part = <T extends HTMLElement>(selector: string) => more.querySelector<T>(selector)!;
    const alpha = () => part<HTMLInputElement>('input[type="range"]');
    const format = () => part<HTMLSelectElement>("select");
    const hex = () => part<HTMLInputElement>('input[type="text"]');
    const channels = () => [...more.querySelectorAll<HTMLInputElement>('input[type="number"]')];
    const recent = () => [...more.querySelectorAll<HTMLButtonElement>(".p2d-color-chip")];
    const type = (input: HTMLInputElement, value: string, commit = true) => {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      if (commit) input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const pick = (value: string) => {
      format().value = value;
      format().dispatchEvent(new Event("change", { bubbles: true }));
    };
    return { ...made, more, alpha, format, hex, channels, recent, type, pick };
  }

  it("is a folded details after the swatches, with the opacity, HEX, RGB and HSL, and the recent colors", () => {
    const { more, alpha, format, hex, channels, palette } = details();
    expect(more.tagName).toBe("DETAILS");
    expect(more.open).toBe(false);
    expect(more.querySelector("summary")?.textContent).toBe("Color details");
    expect(palette.element.querySelectorAll(MORE)).toHaveLength(1);
    expect(alpha().getAttribute("aria-label")).toBe("Color opacity");
    expect([alpha().min, alpha().max, alpha().step]).toEqual(["0", "100", "1"]);
    expect(alpha().getAttribute("aria-valuetext")).toBe("100%");
    expect(more.querySelector("output")?.textContent).toBe("100%");
    expect(format().getAttribute("aria-label")).toBe("Color format");
    expect([...format().options].map((o) => o.value)).toEqual(["hex", "rgb", "hsl"]);
    expect(hex().value).toBe("#1f2328");
    expect(channels().map((c) => c.closest("label")?.hidden)).toEqual([true, true, true]);
    expect(more.querySelector<HTMLElement>(".p2d-color-recent")?.hidden).toBe(true);
    expect(more.querySelector(":popover-open, [popover]")).toBeNull();
  });

  it("starts from the color in use, also when it is one of the colors of the list", () => {
    const { editor, hex } = details();
    expect(hex().value).toBe("#1f2328");
    editor.setColor(RED);
    expect(hex().value).toBe(RED);
  });

  it("makes the next line see-through with the slider, as rgba(), and keeps it out of the recent colors until it is let go", () => {
    const { canvas, drawing, editor, alpha, type, recent, lastStyle } = details();
    editor.setColor(RED);
    type(alpha(), "50", false);
    expect(editor.color).toBe("rgba(224, 49, 49, 0.5)");
    expect(alpha().getAttribute("aria-valuetext")).toBe("50%");
    expect(editor.recentColors).toEqual([]);
    alpha().dispatchEvent(new Event("change", { bubbles: true }));
    expect(editor.color).toBe("rgba(224, 49, 49, 0.5)");
    expect(editor.recentColors).toEqual(["rgba(224, 49, 49, 0.5)"]);
    expect(recent()).toHaveLength(1);
    drag(canvas, LINE);
    expect(lastStyle()).toMatchObject({ strokeStyle: "rgba(224, 49, 49, 0.5)" });
    expect(drawing.toSVG()).toContain("rgba(224, 49, 49, 0.5)");
    type(alpha(), "100");
    expect(editor.color).toBe(RED);
  });

  it("changes the selected shape once, when the slider is let go: one step of Undo", () => {
    const { drawing, editor, alpha, type } = details({ tool: "move" });
    const shape = drawing.add("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    drawing.select(shape);
    type(alpha(), "10", false);
    type(alpha(), "20", false);
    type(alpha(), "30", false);
    expect(drawing.get(shape)?.style.strokeStyle).toBe(BLUE);
    alpha().dispatchEvent(new Event("change", { bubbles: true }));
    expect(drawing.get(shape)?.style.strokeStyle).toBe("rgba(28, 126, 214, 0.3)");
    expect(drawing.toSVG()).toContain("rgba(28, 126, 214, 0.3)");
    expect(editor.color).toBe("#1f2328");
    drawing.undo();
    expect(drawing.get(shape)?.style.strokeStyle).toBe(BLUE);
    expect(alpha().value).toBe("100");
  });

  it("does the same for the fill, and keeps the alpha when the color input gives a new color", () => {
    const { drawing, palette, alpha, type, custom } = details({ tool: "move" });
    const shape = drawing.add("M50 50L150 50L150 150L50 150Z", {
      strokeStyle: BLUE,
      fillStyle: "rgba(255, 0, 0, 0.4)",
      lineWidth: 2,
    });
    drawing.select(shape);
    palette.element
      .querySelector<HTMLButtonElement>('.p2d-target[data-target="fill"]')!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(alpha().value).toBe("40");
    type(alpha(), "70");
    expect(drawing.get(shape)?.style.fillStyle).toBe("rgba(255, 0, 0, 0.7)");
    custom()!.value = PURPLE;
    custom()!.dispatchEvent(new Event("change", { bubbles: true }));
    expect(drawing.get(shape)?.style.fillStyle).toBe("rgba(112, 72, 232, 0.7)");
    drawing.undo();
    drawing.undo();
    expect(drawing.get(shape)?.style.fillStyle).toBe("rgba(255, 0, 0, 0.4)");
  });

  it("types a color as HEX, RGB or HSL, each with its own numbers, and switches between them", () => {
    const { editor, hex, channels, type, pick, format } = details();
    editor.setColor(RED);

    type(hex(), "#2f9e4480");
    expect(editor.color).toBe("rgba(47, 158, 68, 0.5)");
    expect(hex().value).toBe("#2f9e4480");

    pick("rgb");
    expect(format().value).toBe("rgb");
    expect(hex().closest("label")?.hidden).toBe(true);
    expect(channels().map((c) => c.closest("label")?.hidden)).toEqual([false, false, false]);
    expect(channels().map((c) => c.value)).toEqual(["47", "158", "68"]);
    expect(channels().map((c) => c.closest("label")?.textContent)).toEqual(["R", "G", "B"]);
    expect(channels().map((c) => c.max)).toEqual(["255", "255", "255"]);
    expect(editor.color).toBe("rgba(47, 158, 68, 0.5)");
    type(channels()[1]!, "300");
    expect(channels()[1]!.value).toBe("255");
    expect(editor.color).toBe("rgba(47, 255, 68, 0.5)");

    pick("hsl");
    expect(channels().map((c) => c.closest("label")?.textContent)).toEqual(["H", "S", "L"]);
    expect(channels().map((c) => c.max)).toEqual(["360", "100", "100"]);
    expect(channels().map((c) => c.value)).toEqual(["126", "100", "59"]);
    type(channels()[0]!, "0");
    type(channels()[1]!, "100");
    type(channels()[2]!, "50");
    expect(editor.color).toBe("rgba(255, 0, 0, 0.5)");
    type(channels()[2]!, "0");
    expect(editor.color).toBe("rgba(0, 0, 0, 0.5)");
    expect(channels().map((c) => c.value)).toEqual(["0", "100", "0"]);

    pick("hex");
    expect(hex().closest("label")?.hidden).toBe(false);
    expect(hex().value).toBe("#00000080");
  });

  it("keeps the hue of a gray that is typed in HSL, and puts back a number that is not one", () => {
    const { editor, channels, type, pick } = details();
    pick("hsl");
    type(channels()[0]!, "200");
    type(channels()[1]!, "0");
    type(channels()[2]!, "50");
    expect(editor.color).toBe("#808080");
    expect(channels().map((c) => c.value)).toEqual(["200", "0", "50"]);
    channels()[0]!.value = "";
    channels()[0]!.dispatchEvent(new Event("change", { bubbles: true }));
    expect(channels()[0]!.value).toBe("200");
  });

  it("says Not a color for a HEX field that is no color, and changes nothing", () => {
    const { editor, hex, type, more } = details();
    editor.setColor(RED);
    type(hex(), "reddish");
    expect(editor.color).toBe(RED);
    expect(hex().getAttribute("aria-invalid")).toBe("true");
    expect(more.querySelector(".p2d-inspector-error")?.textContent).toBe("Not a color");
    expect(hex().getAttribute("aria-describedby")).toBe(
      more.querySelector(".p2d-inspector-error")?.id,
    );
    type(hex(), "blue");
    expect(editor.color).toBe("#0000ff");
    expect(hex().hasAttribute("aria-invalid")).toBe(false);
  });

  it("lists the colors picked last, the newest first: no more than 6, none twice, none of the list", () => {
    const { editor, hex, type, recent } = details();
    for (const color of [
      "#111111",
      "#222222",
      "#333333",
      "#444444",
      "#555555",
      "#666666",
      "#777777",
    ]) {
      type(hex(), color);
    }
    expect(editor.recentColors).toEqual([
      "#777777",
      "#666666",
      "#555555",
      "#444444",
      "#333333",
      "#222222",
    ]);
    expect(recent()).toHaveLength(6);
    editor.setColor("#444444");
    expect(editor.recentColors).toHaveLength(6);
    expect(new Set(editor.recentColors).size).toBe(6);
    expect(editor.recentColors[0]).toBe("#444444");
    editor.setColor(RED);
    editor.setFill("#E03131");
    expect(editor.recentColors[0]).toBe("#444444");
    editor.setFill(null);
    expect(editor.recentColors).toHaveLength(6);
  });

  it("puts a recent color on the line with one press, also on a selected shape: one step of Undo", () => {
    const { drawing, editor, recent, type, hex } = details({ tool: "move" });
    type(hex(), "#0ca678");
    type(hex(), "#f783ac");
    expect(recent().map((chip) => chip.dataset.color)).toEqual(["#f783ac", "#0ca678"]);
    const shape = drawing.add("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    drawing.select(shape);
    recent()[1]!.click();
    expect(drawing.get(shape)?.style.strokeStyle).toBe("#0ca678");
    expect(editor.recentColors[0]).toBe("#0ca678");
    drawing.undo();
    expect(drawing.get(shape)?.style.strokeStyle).toBe(BLUE);
  });

  it("leaves out the details and the recent colors without `custom`", () => {
    const { palette, editor } = setup({}, { custom: false, fill: true });
    editor.setColor("#0ca678");
    expect(editor.recentColors).toEqual(["#0ca678"]);
    expect(palette.element.querySelector(MORE)).toBeNull();
    expect(palette.element.querySelector(".p2d-color-recent")).toBeNull();
  });

  it("is disabled with the editor, and has no accessibility problems that axe-core finds, unfolded, light or dark, in English or Japanese", async () => {
    // every theme and language in Chromium; in WebKit and Firefox each theme and each language once
    const cases =
      server.browser === "chromium"
        ? ([
            ["light", "en"],
            ["dark", "en"],
            ["light", "ja"],
            ["dark", "ja"],
          ] as const)
        : ([
            ["light", "en"],
            ["dark", "ja"],
          ] as const);
    for (const [theme, lang] of cases) {
      const { container, editor, more, hex, type, alpha, recent } = details({ lang });
      container.dataset.p2dTheme = theme;
      container.style.background = theme === "dark" ? "#15171a" : "#ffffff";
      more.open = true;
      type(hex(), "#0ca678");
      expect(await axeViolations(container)).toEqual([]);
      type(hex(), "nope");
      expect(await axeViolations(container)).toEqual([]);
      editor.disabled = true;
      expect(alpha().disabled).toBe(true);
      expect(recent().every((chip) => chip.disabled)).toBe(true);
      expect(await axeViolations(container)).toEqual([]);
    }
  });

  it("names its parts in Japanese", () => {
    const { more, alpha, format, palette } = details({ lang: "ja" });
    expect(more.querySelector("summary")?.textContent).toBe("色の詳細");
    expect(alpha().getAttribute("aria-label")).toBe("色の不透明度");
    expect(format().getAttribute("aria-label")).toBe("色形式");
    expect(palette.element.querySelector(".p2d-color-recent")?.getAttribute("aria-label")).toBe(
      "最近使った色",
    );
  });
});
