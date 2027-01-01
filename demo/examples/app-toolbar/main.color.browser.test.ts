import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { server, userEvent } from "vitest/browser";
import { inApp, LINE, lastStyle, stroke, THEMES } from "../../testing/app-toolbar-app.ts";
import { addShape, shapeOf } from "../../testing/shapes.ts";
import { axeViolations } from "../../testing/ui.ts";

const RED = "#e03131";
const BLUE = "#1c7ed6";
const PURPLE = "#7048e8";
const BLACK = "#1f2328";
const MORE = ".p2d-color-more";

function setup(options: DrawingAppOptions = {}, width = 1000, height = 640) {
  const made = inApp({ paintPopover: false, ...options }, width, height);
  const { root } = made;
  const palette = root.querySelector<HTMLElement>(".p2d-palette")!;
  const swatch = (name: string) =>
    palette.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
  const face = (radio: HTMLInputElement) =>
    radio.parentElement!.querySelector<HTMLElement>(".p2d-chip-face")!;
  const checked = () =>
    [...palette.querySelectorAll<HTMLInputElement>("input[type=radio]")]
      .filter((r) => r.checked)
      .map((r) => r.getAttribute("aria-label"));
  const custom = () => palette.querySelector<HTMLInputElement>("input[type=color]");
  const target = (kind: "stroke" | "fill") =>
    palette.querySelector<HTMLButtonElement>(`.p2d-target[data-target="${kind}"]`)!;
  const shape = (d: string, style: Record<string, unknown>) => addShape(made.app.drawing, d, style);
  const select = (id: string | null) => made.app.drawing.select(id ? [id] : []);
  return { ...made, palette, swatch, face, checked, custom, target, shape, select };
}

const input = (field: HTMLInputElement | HTMLSelectElement, type = "input") =>
  field.dispatchEvent(new Event(type, { bubbles: true }));

describe("the colors of the app", () => {
  it("is a group named Color with one round swatch for each color, and no color input without customColor", () => {
    const { palette, swatch, face, checked } = setup({ customColor: false });
    expect(palette.querySelector("legend")?.textContent).toBe("Color");
    const radios = [...palette.querySelectorAll<HTMLInputElement>("input[type=radio]")];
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
    expect(checked()).toEqual(["Black"]);
    expect(palette.querySelector("input[type=color]")).toBeNull();
    expect(palette.querySelector(MORE)).toBeNull();
    expect(palette.querySelector(".p2d-color-recent")).toBeNull();
  });

  it("makes the next line the color that is pressed", async () => {
    const { app, canvas, swatch, face, checked } = setup();

    await userEvent.click(face(swatch("Red")));

    expect(app.drawing.color).toBe(RED);
    expect(checked()).toEqual(["Red"]);
    await stroke(canvas, LINE);
    expect(lastStyle(app)).toMatchObject({ strokeStyle: RED });
  });

  it("recolors only the selected shape, and keeps the current color", async () => {
    const { app, swatch, face, checked, shape, select } = setup({ tool: "move" });
    const other = shape("M10 10L50 50", { strokeStyle: BLUE, lineWidth: 5 });
    const selected = shape("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    select(selected);

    await userEvent.click(face(swatch("Red")));

    expect(shapeOf(app.drawing, selected)?.style.strokeStyle).toBe(RED);
    expect(shapeOf(app.drawing, other)?.style.strokeStyle).toBe(BLUE);
    expect(app.drawing.color).toBe(BLACK);
    expect(checked()).toEqual(["Red"]);
    expect(app.tool).toBe("select");
  });

  it("marks the color of the selected shape, and the color of the next shape when none is selected", () => {
    const { app, checked, shape, select } = setup({ tool: "move" });
    const red = shape("M10 10L50 50", { strokeStyle: RED, lineWidth: 5 });
    const blue = shape("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    expect(checked()).toEqual(["Black"]);

    select(red);
    expect(checked()).toEqual(["Red"]);
    select(blue);
    expect(checked()).toEqual(["Blue"]);
    select(null);
    expect(checked()).toEqual(["Black"]);
    expect(app.drawing.color).toBe(BLACK);
  });

  it("marks no color for a selected shape whose color is not in the list, and the color input instead", () => {
    const { checked, custom, shape, select } = setup({ tool: "move" });
    select(shape("M100 100L300 300", { strokeStyle: PURPLE, lineWidth: 5 }));
    expect(checked()).toEqual([]);
    expect(custom()!.dataset.current).toBe("true");
    expect(custom()!.value).toBe(PURPLE);

    select(null);
    expect(checked()).toEqual(["Black"]);
    expect(custom()!.dataset.current).toBe("false");
  });

  it("marks nothing for a selected shape that has no stroke color", () => {
    const { checked, custom, shape, select } = setup({ tool: "move" });
    select(shape("M10 10L50 10L50 50Z", { fillStyle: RED }));
    expect(checked()).toEqual([]);
    expect(custom()!.dataset.current).toBe("false");
  });

  it("recognizes a color by its value, however it is written", () => {
    const named = [{ value: "#ff0000", label: "Pure red" }];
    const { checked, shape, select } = setup({ tool: "move", colors: named });
    for (const css of ["red", "RED", "#F00", "rgb(255, 0, 0)", "hsl(0, 100%, 50%)", "#ff0000ff"]) {
      select(shape("M10 10L50 50", { strokeStyle: css, lineWidth: 5 }));
      expect(checked(), css).toEqual(["Pure red"]);
    }
    for (const css of ["rgba(255, 0, 0, 0.5)", "#ff000080", "#ff0001"]) {
      select(shape("M10 10L50 50", { strokeStyle: css, lineWidth: 5 }));
      expect(checked(), css).toEqual([]);
    }
  });

  it("recolors the selected shape again when the color that is already current is pressed", async () => {
    const { app, swatch, face, shape, select } = setup({ tool: "move" });
    const selected = shape("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    select(selected);

    await userEvent.click(face(swatch("Black")));

    expect(shapeOf(app.drawing, selected)?.style.strokeStyle).toBe(BLACK);
  });

  it("switches back to the pen when a color is pressed with a tool that does not paint", async () => {
    const { app, swatch, face } = setup({ tool: "eraser" });

    await userEvent.click(face(swatch("Green")));

    expect(app.tool).toBe("pen");
    expect(app.drawing.color).toBe("#2f9e44");
  });

  it("starts with the color option, and checks no swatch for a color that is not in the list", () => {
    expect(setup({ color: BLUE }).checked()).toEqual(["Blue"]);
    expect(setup({ color: PURPLE }).checked()).toEqual([]);
    expect(setup({ color: "#E03131" }).checked()).toEqual(["Red"]);
  });

  it("moves between the swatches with the arrow keys", async () => {
    const { app, swatch } = setup();
    swatch("Black").focus();

    await userEvent.keyboard("{ArrowRight}");

    expect(document.activeElement).toBe(swatch("Red"));
    expect(app.drawing.color).toBe(RED);
  });

  it("takes the names and the colors of the options, and the names of the words", () => {
    const named = setup({ colors: ["#000", { value: "#f00", label: "Signal" }] });
    expect(
      [...named.palette.querySelectorAll(".p2d-palette-swatches input[type=radio]")].map((r) =>
        r.getAttribute("aria-label"),
      ),
    ).toEqual(["#000", "Signal"]);

    const ja = setup({ lang: "ja" });
    expect(ja.palette.querySelector("legend")?.textContent).toBe("色");
    expect(ja.swatch("赤").value).toBe(RED);
    expect(ja.custom()?.getAttribute("aria-label")).toBe("ほかの色");

    const words = setup({ labels: { red: "Rouge", colors: "Couleur" } });
    expect(words.palette.querySelector("legend")?.textContent).toBe("Couleur");
    expect(words.swatch("Rouge")).not.toBeNull();
  });

  it("has a color input, and any color it gives becomes the color", async () => {
    const { app, canvas, custom, swatch, face, checked } = setup();
    const field = custom()!;
    expect(field.getAttribute("aria-label")).toBe("Another color");
    expect(field.dataset.current).toBe("false");

    field.value = PURPLE;
    input(field);

    expect(app.drawing.color).toBe(PURPLE);
    expect(checked()).toEqual([]);
    expect(field.dataset.current).toBe("true");
    await stroke(canvas, LINE);
    expect(lastStyle(app)).toMatchObject({ strokeStyle: PURPLE });
    await userEvent.click(face(swatch("Red")));
    expect(checked()).toEqual(["Red"]);
    expect(field.dataset.current).toBe("false");
    expect(field.value).toBe(PURPLE);
  });

  it("shows the color input in a color of its own until the color is not in the list", () => {
    expect(setup().custom()!.value).not.toBe(BLACK);
    expect(setup({ color: "#0ca678" }).custom()!.value).toBe("#0ca678");
  });

  it("recolors the selected shape from the color input once, when the picker gives its color: one step of Undo", () => {
    const { app, custom, shape, select } = setup({ tool: "move" });
    const selected = shape("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    select(selected);
    const field = custom()!;

    for (const passed of ["#111111", "#222222", PURPLE]) {
      field.value = passed;
      input(field);
    }
    expect(shapeOf(app.drawing, selected)?.style.strokeStyle).toBe(BLUE);
    input(field, "change");

    expect(shapeOf(app.drawing, selected)?.style.strokeStyle).toBe(PURPLE);
    expect(app.drawing.color).toBe(BLACK);
    app.drawing.undo();
    expect(shapeOf(app.drawing, selected)?.style.strokeStyle).toBe(BLUE);
  });

  it("shows the color input as a swatch of its color with a rainbow ring, which a press opens", async () => {
    const { custom, face } = setup();
    const field = custom()!;
    const swatch = face(field);
    expect(swatch.style.getPropertyValue("--p2d-swatch")).toBe(PURPLE);
    expect(getComputedStyle(swatch, "::before").backgroundImage).toContain("conic-gradient");
    expect(field.getAttribute("aria-current")).toBeNull();
    let opened = 0;
    field.addEventListener("click", (event) => {
      opened++;
      event.preventDefault();
    });

    await userEvent.click(swatch);
    expect(opened).toBe(1);

    const again = setup({ color: "#0ca678" });
    const current = again.custom()!;
    expect(again.face(current).style.getPropertyValue("--p2d-swatch")).toBe("#0ca678");
    expect(current.getAttribute("aria-current")).toBe("true");
    expect(getComputedStyle(again.face(current)).borderTopColor).toBe("rgb(25, 113, 194)");
  });

  it("is disabled while the app is", async () => {
    const { app, palette, swatch, face, custom } = setup();
    app.disabled = true;

    expect(palette.querySelector<HTMLFieldSetElement>("fieldset")!.disabled).toBe(true);
    expect(swatch("Red").matches(":disabled")).toBe(true);
    expect(custom()?.matches(":disabled")).toBe(true);
    await userEvent.click(face(swatch("Red")), { force: true });
    expect(app.drawing.color).toBe(BLACK);

    app.disabled = false;
    expect(palette.querySelector<HTMLFieldSetElement>("fieldset")!.disabled).toBe(false);
    expect(swatch("Red").matches(":disabled")).toBe(false);
  });

  it("gives each app its own radio group", () => {
    const one = setup();
    const two = setup();
    expect(one.palette.querySelector("input")?.name).not.toBe(
      two.palette.querySelector("input")?.name,
    );
  });

  it("has no accessibility problems that axe-core finds, light or dark, enabled or disabled", async () => {
    for (const theme of THEMES) {
      const { app, container } = setup({ theme });
      expect(await axeViolations(container)).toEqual([]);
      app.disabled = true;
      expect(await axeViolations(container)).toEqual([]);
    }
  });
});

describe("the fill of the colors", () => {
  it("starts on Line, switches to Fill with a None swatch, and the arrow keys switch back", async () => {
    const { palette, swatch, custom, target } = setup();
    expect(target("stroke").getAttribute("aria-checked")).toBe("true");
    expect(target("fill").getAttribute("aria-checked")).toBe("false");
    expect(palette.querySelector(".p2d-chip-none")).toBeNull();

    target("fill").focus();
    await userEvent.click(target("fill"));
    expect(target("stroke").getAttribute("aria-checked")).toBe("false");
    expect(target("fill").getAttribute("aria-checked")).toBe("true");
    expect(swatch("None").checked).toBe(true);
    expect(custom()).not.toBeNull();

    target("fill").focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(target("stroke"));
    expect(target("stroke").getAttribute("aria-checked")).toBe("true");
    expect(palette.querySelector(".p2d-chip-none")).toBeNull();
  });

  it("applies the fill color before drawing shapes, and clears it with None", async () => {
    const { app, canvas, swatch, face, target } = setup({ tool: "rect" });
    await userEvent.click(target("fill"));
    await userEvent.click(face(swatch("Red")));

    expect(app.drawing.fill).toBe(RED);
    await stroke(canvas, [
      [0.1, 0.1],
      [0.4, 0.4],
    ]);
    expect(lastStyle(app)).toMatchObject({ strokeStyle: BLACK, fillStyle: RED });

    await userEvent.click(face(swatch("None")));
    expect(app.drawing.fill).toBeNull();
    await stroke(canvas, [
      [0.5, 0.1],
      [0.8, 0.4],
    ]);
    expect(lastStyle(app)?.fillStyle).toBeUndefined();
  });

  it("changes the fill of the selected shape in one step of Undo, the color input too", async () => {
    const { app, swatch, face, custom, target, shape, select } = setup({ tool: "move" });
    const selected = shape("M50 50L150 50L150 150L50 150Z", { strokeStyle: BLUE, lineWidth: 4 });
    select(selected);

    await userEvent.click(target("fill"));
    await userEvent.click(face(swatch("Red")));
    expect(shapeOf(app.drawing, selected)?.style.fillStyle).toBe(RED);
    expect(app.drawing.fill).toBeNull();

    const field = custom()!;
    field.value = "#111111";
    input(field);
    expect(shapeOf(app.drawing, selected)?.style.fillStyle).toBe(RED);
    field.value = PURPLE;
    input(field, "change");
    expect(shapeOf(app.drawing, selected)?.style.fillStyle).toBe(PURPLE);

    app.drawing.undo();
    expect(shapeOf(app.drawing, selected)?.style.fillStyle).toBe(RED);

    await userEvent.click(face(swatch("None")));
    expect(shapeOf(app.drawing, selected)?.style.fillStyle).toBeUndefined();
    app.drawing.undo();
    expect(shapeOf(app.drawing, selected)?.style.fillStyle).toBe(RED);
  });

  it("disables None in Fill when the selected shape has no stroke, and everything while the app is disabled", async () => {
    const { app, swatch, custom, target, shape, select } = setup({ tool: "move" });
    select(shape("M20 20L80 20L80 80Z", { fillStyle: RED }));

    await userEvent.click(target("fill"));
    expect(swatch("None").matches(":disabled")).toBe(true);
    expect(swatch("Red").matches(":disabled")).toBe(false);

    app.disabled = true;
    expect(target("stroke").matches(":disabled")).toBe(true);
    expect(target("fill").matches(":disabled")).toBe(true);
    expect(swatch("None").matches(":disabled")).toBe(true);
    expect(swatch("Red").matches(":disabled")).toBe(true);
    expect(custom()?.matches(":disabled")).toBe(true);
  });

  it("has no accessibility problems that axe-core finds in Fill, light or dark", async () => {
    for (const theme of THEMES) {
      const { container, target } = setup({ theme });
      await userEvent.click(target("fill"));
      expect(await axeViolations(container)).toEqual([]);
    }
  });
});

describe("the details of a color", () => {
  function details(options: DrawingAppOptions = {}) {
    const made = setup(options);
    const more = made.palette.querySelector<HTMLDetailsElement>(MORE)!;
    const part = <T extends HTMLElement>(selector: string) => more.querySelector<T>(selector)!;
    const alpha = () => part<HTMLInputElement>('input[type="range"]');
    const format = () => part<HTMLSelectElement>("select");
    const hex = () => part<HTMLInputElement>('input[type="text"]');
    const channels = () => [...more.querySelectorAll<HTMLInputElement>('input[type="number"]')];
    const recent = () => [...more.querySelectorAll<HTMLButtonElement>(".p2d-color-chip")];
    const type = (field: HTMLInputElement, value: string, commit = true) => {
      field.value = value;
      input(field);
      if (commit) input(field, "change");
    };
    const pick = (value: string) => {
      format().value = value;
      input(format(), "change");
    };
    return { ...made, more, alpha, format, hex, channels, recent, type, pick };
  }

  it("is a folded details after the swatches, with the opacity, HEX, RGB and HSL, and the recent colors", () => {
    const { more, alpha, format, hex, channels, palette } = details();
    expect(more.tagName).toBe("DETAILS");
    expect(more.open).toBe(false);
    expect(more.querySelector("summary .p2d-color-name")?.textContent).toBe("Custom");
    expect(palette.querySelectorAll(MORE)).toHaveLength(1);
    expect(alpha().getAttribute("aria-label")).toBe("Color opacity");
    expect([alpha().min, alpha().max, alpha().step]).toEqual(["0", "100", "1"]);
    expect(alpha().getAttribute("aria-valuetext")).toBe("100%");
    expect(more.querySelector("output")?.textContent).toBe("100%");
    expect(format().getAttribute("aria-label")).toBe("Color format");
    expect([...format().options].map((o) => o.value)).toEqual(["hex", "rgb", "hsl"]);
    expect(hex().value).toBe(BLACK);
    expect(channels().map((c) => c.closest("label")?.hidden)).toEqual([true, true, true]);
    expect(more.querySelector<HTMLElement>(".p2d-color-recent")?.hidden).toBe(true);
    expect(more.querySelector(":popover-open, [popover]")).toBeNull();
  });

  it("starts from the color in use, also when it is one of the colors of the list", () => {
    expect(details().hex().value).toBe(BLACK);
    expect(details({ color: RED }).hex().value).toBe(RED);
  });

  it("makes the next line see-through with the slider, as rgba(), and keeps it out of the recent colors until it is let go", async () => {
    const { app, canvas, alpha, type, recent, more } = details({ color: RED });
    type(alpha(), "50", false);
    expect(app.drawing.color).toBe("rgba(224, 49, 49, 0.5)");
    expect(alpha().getAttribute("aria-valuetext")).toBe("50%");
    expect(recent()).toHaveLength(0);
    expect(more.querySelector<HTMLElement>(".p2d-color-recent")?.hidden).toBe(true);
    input(alpha(), "change");
    expect(app.drawing.color).toBe("rgba(224, 49, 49, 0.5)");
    expect(recent().map((chip) => chip.dataset.color)).toEqual(["rgba(224, 49, 49, 0.5)"]);
    await stroke(canvas, LINE);
    expect(lastStyle(app)).toMatchObject({ strokeStyle: "rgba(224, 49, 49, 0.5)" });
    expect(app.drawing.toSVG()).toContain("rgba(224, 49, 49, 0.5)");
    type(alpha(), "100");
    expect(app.drawing.color).toBe(RED);
  });

  it("changes the selected shape once, when the slider is let go: one step of Undo", () => {
    const { app, alpha, type, shape, select } = details({ tool: "move" });
    const selected = shape("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    select(selected);
    type(alpha(), "10", false);
    type(alpha(), "20", false);
    type(alpha(), "30", false);
    expect(shapeOf(app.drawing, selected)?.style.strokeStyle).toBe(BLUE);
    input(alpha(), "change");
    expect(shapeOf(app.drawing, selected)?.style.strokeStyle).toBe("rgba(28, 126, 214, 0.3)");
    expect(app.drawing.toSVG()).toContain("rgba(28, 126, 214, 0.3)");
    expect(app.drawing.color).toBe(BLACK);
    app.drawing.undo();
    expect(shapeOf(app.drawing, selected)?.style.strokeStyle).toBe(BLUE);
    expect(alpha().value).toBe("100");
  });

  it("does the same for the fill, and keeps the alpha when the color input gives a new color", () => {
    const { app, alpha, type, custom, target, shape, select } = details({ tool: "move" });
    const selected = shape("M50 50L150 50L150 150L50 150Z", {
      strokeStyle: BLUE,
      fillStyle: "rgba(255, 0, 0, 0.4)",
      lineWidth: 2,
    });
    select(selected);
    target("fill").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(alpha().value).toBe("40");
    type(alpha(), "70");
    expect(shapeOf(app.drawing, selected)?.style.fillStyle).toBe("rgba(255, 0, 0, 0.7)");
    custom()!.value = PURPLE;
    input(custom()!, "change");
    expect(shapeOf(app.drawing, selected)?.style.fillStyle).toBe("rgba(112, 72, 232, 0.7)");
    app.drawing.undo();
    app.drawing.undo();
    expect(shapeOf(app.drawing, selected)?.style.fillStyle).toBe("rgba(255, 0, 0, 0.4)");
  });

  it("types a color as HEX, RGB or HSL, each with its own numbers, and switches between them", () => {
    const { app, hex, channels, type, pick, format } = details({ color: RED });

    type(hex(), "#2f9e4480");
    expect(app.drawing.color).toBe("rgba(47, 158, 68, 0.5)");
    expect(hex().value).toBe("#2f9e4480");

    pick("rgb");
    expect(format().value).toBe("rgb");
    expect(hex().closest("label")?.hidden).toBe(true);
    expect(channels().map((c) => c.closest("label")?.hidden)).toEqual([false, false, false]);
    expect(channels().map((c) => c.value)).toEqual(["47", "158", "68"]);
    expect(channels().map((c) => c.closest("label")?.textContent)).toEqual(["R", "G", "B"]);
    expect(channels().map((c) => c.max)).toEqual(["255", "255", "255"]);
    expect(app.drawing.color).toBe("rgba(47, 158, 68, 0.5)");
    type(channels()[1]!, "300");
    expect(channels()[1]!.value).toBe("255");
    expect(app.drawing.color).toBe("rgba(47, 255, 68, 0.5)");

    pick("hsl");
    expect(channels().map((c) => c.closest("label")?.textContent)).toEqual(["H", "S", "L"]);
    expect(channels().map((c) => c.max)).toEqual(["360", "100", "100"]);
    expect(channels().map((c) => c.value)).toEqual(["126", "100", "59"]);
    type(channels()[0]!, "0");
    type(channels()[1]!, "100");
    type(channels()[2]!, "50");
    expect(app.drawing.color).toBe("rgba(255, 0, 0, 0.5)");
    type(channels()[2]!, "0");
    expect(app.drawing.color).toBe("rgba(0, 0, 0, 0.5)");
    expect(channels().map((c) => c.value)).toEqual(["0", "100", "0"]);

    pick("hex");
    expect(hex().closest("label")?.hidden).toBe(false);
    expect(hex().value).toBe("#00000080");
  });

  it("keeps the hue of a gray that is typed in HSL, and puts back a number that is not one", () => {
    const { app, channels, type, pick } = details();
    pick("hsl");
    type(channels()[0]!, "200");
    type(channels()[1]!, "0");
    type(channels()[2]!, "50");
    expect(app.drawing.color).toBe("#808080");
    expect(channels().map((c) => c.value)).toEqual(["200", "0", "50"]);
    channels()[0]!.value = "";
    input(channels()[0]!, "change");
    expect(channels()[0]!.value).toBe("200");
  });

  it("reads a color in any CSS syntax that is typed in the HEX field", () => {
    const { app, hex, type } = details();
    const read: [string, string][] = [
      ["#f0a", "#ff00aa"],
      ["#1c7ed6", BLUE],
      ["rgb(47, 158, 68)", "#2f9e44"],
      ["rgba(28, 126, 214, 0.4)", "rgba(28, 126, 214, 0.4)"],
      ["hsl(0, 100%, 50%)", "#ff0000"],
      ["rebeccapurple", "#663399"],
      ["black", "#000000"],
      ["white", "#ffffff"],
      ["transparent", "rgba(0, 0, 0, 0)"],
    ];
    for (const [typed, color] of read) {
      type(hex(), typed);
      expect(app.drawing.color, typed).toBe(color);
      expect(hex().hasAttribute("aria-invalid"), typed).toBe(false);
    }
  });

  it("says Not a color for a HEX field that is no color, and changes nothing", () => {
    const { app, hex, type, more } = details({ color: RED });
    for (const typed of ["reddish", "not-a-color", "#12345", "rgb(1, 2)", "   "]) {
      type(hex(), typed);
      expect(app.drawing.color, typed).toBe(RED);
      expect(hex().getAttribute("aria-invalid"), typed).toBe("true");
      expect(more.querySelector(".p2d-inspector-error")?.textContent, typed).toBe("Not a color");
      expect(hex().getAttribute("aria-describedby")).toBe(
        more.querySelector(".p2d-inspector-error")?.id,
      );
    }
    type(hex(), "blue");
    expect(app.drawing.color).toBe("#0000ff");
    expect(hex().hasAttribute("aria-invalid")).toBe(false);
  });

  it("lists the colors picked last, the newest first: no more than 6, none twice, none of the list", async () => {
    const { app, hex, type, recent, swatch, face, target } = details();
    const COLORS = ["#111111", "#222222", "#333333", "#444444", "#555555", "#666666", "#777777"];
    for (const color of COLORS) type(hex(), color);
    expect(recent().map((chip) => chip.dataset.color)).toEqual([
      "#777777",
      "#666666",
      "#555555",
      "#444444",
      "#333333",
      "#222222",
    ]);
    const chip = (color: string) => recent().find((c) => c.dataset.color === color)!;
    chip("#444444").click();
    expect(app.drawing.color).toBe("#444444");
    expect(recent()).toHaveLength(6);
    expect(new Set(recent().map((c) => c.dataset.color)).size).toBe(6);
    expect(recent()[0]?.dataset.color).toBe("#444444");
    await userEvent.click(face(swatch("Red")));
    expect(recent()[0]?.dataset.color).toBe("#444444");
    await userEvent.click(target("fill"));
    await userEvent.click(face(swatch("Red")));
    expect(recent()[0]?.dataset.color).toBe("#444444");
    await userEvent.click(face(swatch("None")));
    expect(recent()).toHaveLength(6);
  });

  it("puts a recent color on the line with one press, also on a selected shape: one step of Undo", () => {
    const { app, recent, type, hex, shape, select } = details({ tool: "move" });
    type(hex(), "#0ca678");
    type(hex(), "#f783ac");
    expect(recent().map((chip) => chip.dataset.color)).toEqual(["#f783ac", "#0ca678"]);
    const selected = shape("M100 100L300 300", { strokeStyle: BLUE, lineWidth: 5 });
    select(selected);
    recent()[1]!.click();
    expect(shapeOf(app.drawing, selected)?.style.strokeStyle).toBe("#0ca678");
    expect(recent()[0]?.dataset.color).toBe("#0ca678");
    app.drawing.undo();
    expect(shapeOf(app.drawing, selected)?.style.strokeStyle).toBe(BLUE);
  });

  it("shows the color input as the color that was typed", () => {
    const { custom, type, hex, face } = details();
    type(hex(), "#0ca678");
    expect(custom()!.value).toBe("#0ca678");
    expect(face(custom()!).style.getPropertyValue("--p2d-swatch")).toBe("#0ca678");
    expect(custom()!.getAttribute("aria-current")).toBe("true");
  });

  it("is disabled with the app, and has no accessibility problems that axe-core finds, unfolded, light or dark, in English or Japanese", async () => {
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
      const { app, container, more, hex, type, alpha, recent } = details({ theme, lang });
      more.open = true;
      type(hex(), "#0ca678");
      expect(await axeViolations(container)).toEqual([]);
      type(hex(), "nope");
      expect(await axeViolations(container)).toEqual([]);
      app.disabled = true;
      expect(alpha().disabled).toBe(true);
      expect(recent().every((chip) => chip.disabled)).toBe(true);
      expect(await axeViolations(container)).toEqual([]);
    }
  });

  it("says the code of the color at the end of its line, before the chevron, and follows the color", () => {
    const { more, hex, type } = details();
    const summary = more.querySelector("summary") as HTMLElement;
    const name = summary.querySelector(".p2d-color-name") as HTMLElement;
    const code = summary.querySelector(".p2d-color-code") as HTMLElement;
    expect(code.textContent).toBe(hex().value);
    expect(code.textContent).toMatch(/^#[0-9a-f]{6}$/);
    expect(code.getBoundingClientRect().top).toBeLessThan(name.getBoundingClientRect().bottom);
    expect(code.getBoundingClientRect().right).toBeGreaterThan(
      summary.getBoundingClientRect().right - 40,
    );
    type(hex(), "#e0313180");
    expect(code.textContent).toBe("#e0313180");
  });

  it("names its parts in Japanese", () => {
    const { more, alpha, format, palette } = details({ lang: "ja" });
    expect(more.querySelector("summary .p2d-color-name")?.textContent).toBe("カスタム");
    expect(alpha().getAttribute("aria-label")).toBe("色の不透明度");
    expect(format().getAttribute("aria-label")).toBe("色の書き方");
    expect(palette.querySelector(".p2d-color-recent")?.getAttribute("aria-label")).toBe(
      "最近使った色",
    );
  });
});
// 時間を測るための一時的な行
