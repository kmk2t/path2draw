import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fire, frames, setup as mount } from "../../testing/app-main-mount.ts";
import { solidSrc } from "../../testing/pictures.ts";
import { shapeOf } from "../../testing/shapes.ts";
import { axeViolations, later } from "../../testing/ui.ts";

const SIZES = {
  wide: [1280, 800],
  phone: [390, 844],
  small: [320, 640],
  sideways: [844, 390],
} as const;
type Size = keyof typeof SIZES;

const RED = "#e03131";
const ORANGE = "#f08c00";
const BLUE = "#1c7ed6";

const SHAPES = [
  { id: "box", d: "M40 100H140V200H40Z", style: { fillStyle: "#ffd43b", strokeStyle: BLUE } },
  { id: "line", d: "M160 100L230 200", style: { strokeStyle: RED, lineWidth: 5 } },
  {
    id: "words",
    d: "M40 240H140V270H40Z",
    text: { value: "Hi", size: 24, family: "sans-serif" as const },
    style: { fillStyle: "#1f2328" },
  },
  {
    id: "photo",
    d: "M0 0H80V60H0Z",
    image: { src: solidSrc(RED), width: 80, height: 60 },
    transform: [1, 0, 0, 1, 160, 240] as const,
    style: {},
  },
];

async function setup(size: Size, options: DrawingAppOptions = {}) {
  const [width, height] = SIZES[size];
  await page.viewport(width, height);
  later(() => void page.viewport(1280, 800));
  const mounted = mount({ tool: "select", ...options }, width, height);
  // 44px targets, as on a phone; the browsers of the tests have a mouse
  if (size !== "wide") mounted.root.style.setProperty("--p2d-target", "44px");
  const { app, root } = mounted;
  const { drawing } = app;
  drawing.update(SHAPES);
  await frames();
  const all = <T extends HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const seen = <T extends HTMLElement>(selector: string) =>
    all<T>(selector).filter((e) => e.checkVisibility());
  const barColor = () =>
    seen<HTMLButtonElement>(".p2d-selection > button").find(
      (b) => b.getAttribute("aria-label") === "Color",
    );
  const paintButton = () => root.querySelector<HTMLButtonElement>(".p2d-paint-button")!;
  const panel = () => root.querySelector<HTMLElement>(".p2d-paint-panel")!;
  const panelIsOpen = () => panel().matches(":popover-open");
  const style = () => root.querySelector<HTMLElement>(".p2d-inspector")!;
  const styleRadio = (name: string) =>
    style().querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
  const face = (name: string) =>
    styleRadio(name).parentElement!.querySelector<HTMLElement>(".p2d-chip-face")!;
  const target = (kind: "stroke" | "fill") =>
    style().querySelector<HTMLButtonElement>(`.p2d-target[data-target="${kind}"]`)!;
  const select = async (...ids: string[]) => {
    drawing.select(ids);
    await frames();
  };
  const openStyle = async (...ids: string[]) => {
    await select(...ids);
    await userEvent.click(barColor()!);
    await frames();
  };
  return {
    ...mounted,
    drawing,
    all,
    seen,
    barColor,
    paintButton,
    panel,
    panelIsOpen,
    style,
    styleRadio,
    face,
    target,
    select,
    openStyle,
  };
}

function isUncovered(element: Element): boolean {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) return false;
  return [
    [left + 4, (top + bottom) / 2],
    [right - 4, (top + bottom) / 2],
    [(left + right) / 2, top + 4],
    [(left + right) / 2, bottom - 4],
  ].every(([x, y]) => {
    const hit = document.elementFromPoint(x!, y!);
    return !!hit && !!element.closest("label, button")?.contains(hit);
  });
}

async function finger(element: HTMLElement) {
  const init = { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 7 };
  element.dispatchEvent(new PointerEvent("pointerdown", init));
  element.dispatchEvent(new PointerEvent("pointerup", init));
  await new Promise((done) => setTimeout(done));
  element.click();
  await frames();
}

describe("the color button of the bar beside a selected shape", () => {
  for (const size of Object.keys(SIZES) as Size[]) {
    it(`opens Style itself, with the colors in sight and one press to change it, ${size}`, async () => {
      const t = await setup(size);
      await t.openStyle("box");

      expect(t.panelIsOpen()).toBe(false);
      expect(t.style().checkVisibility()).toBe(true);
      expect(t.target("fill").getAttribute("aria-checked")).toBe("true");
      expect(document.activeElement).toBe(
        t.style().querySelector(".p2d-palette input:checked") ?? t.styleRadio("None"),
      );
      const circles = [...t.style().querySelectorAll(".p2d-palette .p2d-chip-face")];

      expect(circles).toHaveLength(7);
      for (const circle of circles) expect(isUncovered(circle)).toBe(true);

      await userEvent.click(t.face("Orange"));
      expect(shapeOf(t.drawing, "box")?.style).toMatchObject({
        fillStyle: ORANGE,
        strokeStyle: BLUE,
      });
      t.drawing.undo();
      expect(shapeOf(t.drawing, "box")?.style.fillStyle).toBe("#ffd43b");
    });

    it(`takes a finger too: the line of a shape without a fill, ${size}`, async () => {
      const t = await setup(size);
      await t.select("line");
      await finger(t.barColor()!);
      expect(t.target("stroke").getAttribute("aria-checked")).toBe("true");
      await finger(t.styleRadio("Green"));
      expect(shapeOf(t.drawing, "line")?.style.strokeStyle).toBe("#2f9e44");
      expect(t.panelIsOpen()).toBe(false);
    });
  }

  it("gives the focus back to itself on Escape, from the sheet", async () => {
    const t = await setup("phone");
    await t.openStyle("box");
    await userEvent.keyboard("{Escape}");
    await frames();
    expect(t.side().checkVisibility()).toBe(false);
    expect(document.activeElement).toBe(t.barColor());
  });
});

describe("the button of the colors at the bottom", () => {
  for (const size of ["wide", "phone", "small", "sideways"] as const) {
    it(`opens Style while a shape is selected, and its own panel while none is, ${size}`, async () => {
      const t = await setup(size);
      await userEvent.click(t.paintButton());
      expect(t.panelIsOpen()).toBe(true);
      await userEvent.keyboard("{Escape}");

      await t.select("line");
      await userEvent.click(t.paintButton());
      await frames();
      expect(t.panelIsOpen()).toBe(false);
      expect(t.paintButton().getAttribute("aria-expanded")).toBe("false");
      expect(t.style().checkVisibility()).toBe(true);
      expect(t.target("stroke").getAttribute("aria-checked")).toBe("true");
    });
  }

  it("closes its panel when a shape gets selected", async () => {
    const t = await setup("wide");
    await userEvent.click(t.paintButton());
    await t.select("box");
    expect(t.panelIsOpen()).toBe(false);
  });

  it("opens Style in an app without colors too", async () => {
    const t = await setup("wide", { colors: false });
    await t.select("line");
    await userEvent.click(t.paintButton());
    await frames();
    expect(t.panelIsOpen()).toBe(false);
    expect(t.style().checkVisibility()).toBe(true);
  });

  for (const [name, options] of [
    ["inspector: false", { inspector: false }],
    ["layers: false", { layers: false }],
  ] as const) {
    it(`keeps the panel for a selected shape with ${name}, which has no Style`, async () => {
      const t = await setup("wide", options);
      await t.select("line");
      await userEvent.click(t.barColor()!);
      expect(t.panelIsOpen()).toBe(true);
      await userEvent.keyboard("{Escape}");
      await userEvent.click(t.paintButton());
      expect(t.panelIsOpen()).toBe(true);
      await userEvent.click(t.panel().querySelector('input[aria-label="Blue"] + .p2d-chip-face')!);
      expect(shapeOf(t.drawing, "line")?.style.strokeStyle).toBe(BLUE);
    });
  }
});

describe("Style, the one place for the color and the width of a selected shape", () => {
  it("has color, width, opacity and dashes from the top", async () => {
    const t = await setup("wide");
    await t.openStyle("box");
    const dashes = t.style().querySelector<HTMLDetailsElement>('[data-section="style"]')!;
    const tops = [
      t.style().querySelector(".p2d-palette")!,
      t.style().querySelector(".p2d-widths")!,
      t.style().querySelector("input[type=range][id$=-opacity]")!,
      dashes,
    ].map((e) => e.getBoundingClientRect().top);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });

  it("leaves no second place for them: one set of colors and of widths, no other field", async () => {
    const t = await setup("wide");
    await t.openStyle("box");
    expect(t.panelIsOpen()).toBe(false);
    expect(t.seen(".p2d-palette")).toHaveLength(1);
    expect(t.seen(".p2d-widths")).toHaveLength(1);
    expect(t.seen(".p2d-inspector > .p2d-inspector-row .p2d-color-field")).toEqual([]);
    expect(t.all(".p2d-more-styles")).toEqual([]);
  });

  it("sets the width in one press, as one step of Undo", async () => {
    const t = await setup("wide");
    await t.openStyle("line");
    await userEvent.click(t.face("Thick"));
    expect(shapeOf(t.drawing, "line")?.style.lineWidth).toBe(12);
    t.drawing.undo();
    expect(shapeOf(t.drawing, "line")?.style.lineWidth).toBe(5);
  });

  it("takes the line or the fill away with None, but not both", async () => {
    const t = await setup("wide");
    await t.openStyle("box");
    await userEvent.click(t.face("None"));
    expect(shapeOf(t.drawing, "box")?.style).not.toHaveProperty("fillStyle");
    await userEvent.click(t.target("stroke"));
    expect(t.styleRadio("None").disabled).toBe(true);
    await userEvent.click(t.target("fill"));
    await userEvent.click(t.face("Red"));
    await userEvent.click(t.target("stroke"));
    await userEvent.click(t.face("None"));
    expect(shapeOf(t.drawing, "box")?.style).not.toHaveProperty("strokeStyle");
    expect(shapeOf(t.drawing, "box")?.style.fillStyle).toBe(RED);
  });

  it("has only the color of a text, and no color or width for an image", async () => {
    const t = await setup("wide");
    await t.openStyle("words");
    expect(t.seen(".p2d-inspector .p2d-target").map((b) => b.textContent)).toEqual(["Fill"]);
    expect(t.seen(".p2d-inspector .p2d-widths")).toEqual([]);
    expect(t.styleRadio("None").disabled).toBe(true);
    await userEvent.click(t.face("Red"));
    expect(shapeOf(t.drawing, "words")?.style.fillStyle).toBe(RED);

    await t.select("photo");
    expect(t.barColor()).toBeUndefined();
    await userEvent.click(t.paintButton());
    await frames();
    expect(t.panelIsOpen()).toBe(false);
    expect(t.seen(".p2d-inspector .p2d-palette, .p2d-inspector .p2d-widths")).toEqual([]);
  });

  it("changes every selected shape in one step of Undo, and marks no color they do not share", async () => {
    const t = await setup("wide");
    await t.openStyle("line", "box", "photo");
    expect(t.style().querySelector(".p2d-palette input:checked")).toBeNull();
    await userEvent.click(t.face("Orange"));
    expect(shapeOf(t.drawing, "line")?.style.strokeStyle).toBeDefined();
    const after = t.drawing.toJSON();
    t.drawing.undo();
    expect(shapeOf(t.drawing, "box")?.style.fillStyle).toBe("#ffd43b");
    expect(shapeOf(t.drawing, "line")?.style.strokeStyle).toBe(RED);
    expect(t.drawing.toJSON()).not.toEqual(after);
  });

  it("has no accessibility problems that axe-core finds", async () => {
    const t = await setup("phone");
    await t.openStyle("box");
    expect(await axeViolations(t.container)).toEqual([]);
  });

  it("selects a shape with a finger and changes its color in four presses", async () => {
    const t = await setup("phone");
    const { canvas, drawing } = t;
    const box = canvas.getBoundingClientRect();
    const at = drawing.pointOf({ clientX: box.left, clientY: box.top });
    const to = drawing.pointOf({ clientX: box.right, clientY: box.bottom });
    const onTheLine: [number, number] = [
      (195 - at.x) / (to.x - at.x),
      (150 - at.y) / (to.y - at.y),
    ];
    fire(canvas, "pointerdown", onTheLine, { pointerType: "touch" });
    fire(canvas, "pointerup", onTheLine, { pointerType: "touch" });
    await frames();
    expect(drawing.selection.ids).toEqual(["line"]);
    await finger(t.barColor()!);
    await finger(t.styleRadio("Blue"));
    expect(shapeOf(drawing, "line")?.style.strokeStyle).toBe(BLUE);
  });
});
// 時間を測るための一時的な行
