import type { ShapeData } from "path2draw";
import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { fire, frames, key, setup } from "../../testing/app-main-mount.ts";
import { axeViolations, openLayers, openSettings } from "../../testing/ui.ts";

type Mounted = ReturnType<typeof setup>;

const field = (root: HTMLElement) =>
  root.querySelector<HTMLTextAreaElement>(".p2d-app-canvas + textarea");
const texts = ({ app }: Mounted): ShapeData[] => app.drawing.shapes.filter((shape) => shape.text);
const widthOf = (d: string) => Number(/^M0 0H([\d.]+)V/.exec(d)?.[1]);
const names = ({ root }: Mounted) =>
  [...root.querySelectorAll(".p2d-layer-name")].map((name) => name.textContent);

function press(mounted: Mounted, at: [number, number]): void {
  fire(mounted.canvas, "pointerdown", at);
  fire(mounted.canvas, "pointerup", at);
}

async function typeText(mounted: Mounted, words: string, at: [number, number] = [0.3, 0.3]) {
  key(mounted.canvas, { key: "t" });
  press(mounted, at);
  const open = field(mounted.root);
  expect(open).not.toBeNull();
  await userEvent.keyboard(words);
  await userEvent.keyboard("{Escape}");
  expect(field(mounted.root)).toBeNull();
}

function inspectorOf({ root }: Mounted) {
  const inspector = root.querySelector<HTMLFieldSetElement>(".p2d-inspector") as HTMLElement;
  const shown = (element: Element | null) =>
    element instanceof HTMLElement && element.checkVisibility();
  const labelled = (name: string) => {
    const label = [...inspector.querySelectorAll("label")].find((l) => l.textContent === name);
    return label ? (inspector.querySelector(`#${CSS.escape(label.htmlFor)}`) as HTMLElement) : null;
  };
  return { inspector, shown, labelled };
}

function withText(options: DrawingAppOptions = {}, width = 1000) {
  const mounted = setup(options, width, 700);
  openLayers(mounted.root);
  const { app } = mounted;
  app.drawing.update([
    {
      id: "words",
      d: "M0 0H50V24H0Z",
      style: { fillStyle: "#e03131" },
      text: { value: "Hello", size: 20, family: "sans-serif" },
      transform: [1, 0, 0, 1, 40, 60],
    },
  ]);
  return mounted;
}

describe("the Text tool of the app", () => {
  it("is on the toolbar after Line by default, named Text, with the T key", () => {
    const mounted = setup();
    expect(mounted.tools().slice(0, 4)).toEqual(["pen", "line", "text", "rect"]);
    const radio = mounted.root.querySelector<HTMLInputElement>('.p2d-toolbar input[value="text"]');
    const tool = radio?.closest<HTMLElement>("[data-tool]");
    expect(tool?.textContent).toContain("Text");
    key(mounted.canvas, { key: "t" });
    expect(mounted.app.tool).toBe("text");
    expect(radio?.checked).toBe(true);
  });

  it("adds a text by typing where the canvas is pressed, in the color of the app, as one undo step, on an infinite canvas", async () => {
    const mounted = setup();
    const { app, root } = mounted;
    expect(Number.isFinite(app.drawing.width)).toBe(false);
    await typeText(mounted, "Hello{Enter}there");
    const [text, ...others] = texts(mounted);
    expect(others).toHaveLength(0);
    expect(text?.text).toEqual({ value: "Hello\nthere", size: 20, family: "sans-serif" });
    expect(text?.style.fillStyle).toBe(app.drawing.color);
    expect(names(mounted)).toEqual(["Text"]);
    app.drawing.undo();
    expect(texts(mounted)).toHaveLength(0);
    expect(field(root)).toBeNull();
  });

  it("names its text field Text, and テキスト in Japanese", () => {
    const mounted = setup({ lang: "ja" });
    key(mounted.canvas, { key: "t" });
    press(mounted, [0.3, 0.3]);
    expect(field(mounted.root)?.getAttribute("aria-label")).toBe("テキスト");
    const radio = mounted.root.querySelector('.p2d-toolbar input[value="text"]');
    expect(radio?.closest("[data-tool]")?.textContent).toContain("テキスト");
  });

  it("is left out when tools has no text, and the T key does nothing", () => {
    const mounted = setup({ tools: ["pen", "line", "eraser", "move", "edit"] });
    expect(mounted.tools()).not.toContain("text");
    expect(mounted.root.querySelector('[data-tool="text"]')).toBeNull();
    key(mounted.canvas, { key: "t" });
    expect(mounted.app.tool).toBe("pen");
  });

  it("is picked from the toolbar with the arrow keys alone", async () => {
    const mounted = setup();
    const line = mounted.root.querySelector<HTMLInputElement>('.p2d-toolbar input[value="line"]');
    line?.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(mounted.app.tool).toBe("text");
    expect(document.activeElement).toBe(
      mounted.root.querySelector('.p2d-toolbar input[value="text"]'),
    );
  });

  it("colors a selected text with the colors of the app, and a width leaves it as it is", () => {
    const mounted = withText();
    const { app, root } = mounted;
    app.drawing.select(["words"]);
    const blue = root.querySelector<HTMLInputElement>('input[type="radio"][aria-label="Blue"]');
    blue?.click();
    const [text] = texts(mounted);
    expect(text?.style).toEqual({ fillStyle: "#1c7ed6" });
    const thick = root.querySelector<HTMLInputElement>('input[type="radio"][aria-label="Thick"]');
    thick?.click();
    expect(texts(mounted)[0]?.style).toEqual({ fillStyle: "#1c7ed6" });
    app.drawing.undo();
    expect(texts(mounted)[0]?.style).toEqual({ fillStyle: "#e03131" });
  });

  it("draws its words, not a box, in the small picture of the layers", async () => {
    const mounted = withText();
    await frames();
    const thumb = mounted.root.querySelector<HTMLCanvasElement>(".p2d-layer-thumb");
    const ctx = thumb?.getContext("2d") as CanvasRenderingContext2D;
    const { data } = ctx.getImageData(0, 0, thumb?.width ?? 0, thumb?.height ?? 0);
    let red = 0;
    let paper = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, g = 0, b = 0, a = 0] = data.subarray(i, i + 4);
      if (a < 200) continue;
      paper++;
      if (r > 150 && g < 120 && b < 120) red++;
    }
    expect(red).toBeGreaterThan(0);
    expect(red / paper).toBeLessThan(0.35);
  });
});

describe("the details of a selected text", () => {
  it("show its Size and Font with its fill and opacity, and none of the parts of a line", () => {
    const mounted = withText();
    mounted.app.drawing.select(["words"]);
    const { inspector, shown, labelled } = inspectorOf(mounted);
    const size = labelled("Size") as HTMLInputElement;
    const font = labelled("Font") as HTMLSelectElement;
    expect(shown(size)).toBe(true);
    expect(shown(font)).toBe(true);
    expect(size.value).toBe("20");
    expect(font.value).toBe("sans-serif");
    expect([...font.options].map((o) => [o.value, o.text])).toEqual([
      ["sans-serif", "Sans-serif"],
      ["serif", "Serif"],
      ["monospace", "Monospace"],
    ]);
    expect(shown(labelled("Opacity"))).toBe(true);
    expect(shown(labelled("Width"))).toBe(false);
    const groups = [...inspector.querySelectorAll('[role="group"]')].filter(shown);
    const nameOf = (g: Element) => document.getElementById(g.getAttribute("aria-labelledby") ?? "");
    expect(groups.map((g) => nameOf(g)?.textContent)).toEqual(["Fill"]);
    for (const section of ["style", "path"]) {
      expect(shown(inspector.querySelector(`details[data-section="${section}"]`))).toBe(false);
    }
    const geometry = inspector.querySelector<HTMLDetailsElement>(
      'details[data-section="geometry"]',
    );
    geometry!.open = true;
    const names = [...geometry!.querySelectorAll("label")].filter(shown);
    expect(names.map((label) => label.textContent)).toEqual(["X", "Y", "Angle"]);
  });

  it("change its size and its font, each as one undo step, with its box measured again", async () => {
    const mounted = withText();
    const { app } = mounted;
    app.drawing.select(["words"]);
    const { labelled } = inspectorOf(mounted);
    const size = labelled("Size") as HTMLInputElement;
    const before = texts(mounted)[0] as ShapeData;
    expect(widthOf(before.d)).toBe(50);

    await userEvent.clear(size);
    await userEvent.type(size, "40{Enter}");
    const bigger = texts(mounted)[0] as ShapeData;
    expect(bigger.text).toEqual({ value: "Hello", size: 40, family: "sans-serif" });
    expect(bigger.transform).toEqual([1, 0, 0, 1, 40, 60]);
    expect(bigger.d).toMatch(/V48H0Z$/);
    expect(widthOf(bigger.d)).toBeGreaterThan(60);

    const font = labelled("Font") as HTMLSelectElement;
    await userEvent.selectOptions(font, "monospace");
    const mono = texts(mounted)[0] as ShapeData;
    expect(mono.text?.family).toBe("monospace");
    expect(mono.d).not.toBe(bigger.d);
    expect(font.value).toBe("monospace");

    app.drawing.undo();
    expect(texts(mounted)[0]?.text).toEqual(bigger.text);
    app.drawing.undo();
    expect(texts(mounted)[0]?.text).toEqual(before.text);
    expect(texts(mounted)[0]?.d).toBe(before.d);
    await frames();
    expect(size.value).toBe("20");
    expect(font.value).toBe("sans-serif");
  });

  it("show the size the text shows at, and keep the scale of a text that was resized", async () => {
    const mounted = withText();
    const { app } = mounted;
    app.drawing.update([{ id: "words", transform: [2, 0, 0, 2, 40, 60] }]);
    app.drawing.select(["words"]);
    const size = inspectorOf(mounted).labelled("Size") as HTMLInputElement;
    expect(size.value).toBe("40");
    await userEvent.clear(size);
    await userEvent.type(size, "30{Enter}");
    const [text] = texts(mounted);
    expect(text?.text?.size).toBe(15);
    expect(text?.transform).toEqual([2, 0, 0, 2, 40, 60]);
  });

  it("leave the text as it is for a size that is not over 0", async () => {
    const mounted = withText();
    mounted.app.drawing.select(["words"]);
    const size = inspectorOf(mounted).labelled("Size") as HTMLInputElement;
    await userEvent.clear(size);
    await userEvent.type(size, "0{Enter}");
    expect(texts(mounted)[0]?.text?.size).toBe(20);
    expect(size.value).toBe("20");
    expect(mounted.app.drawing.canUndo).toBe(true);
    mounted.app.drawing.undo();
    expect(texts(mounted)).toHaveLength(0);
  });

  it("are reached and changed with the keyboard alone: the layers select the text, Tab goes to Size", async () => {
    const mounted = withText();
    const { root } = mounted;
    const row = root.querySelector<HTMLElement>(".p2d-layer-row") as HTMLElement;
    row.focus();
    await userEvent.keyboard("{Enter}");
    expect(mounted.app.drawing.selection.ids).toEqual(["words"]);
    const { labelled } = inspectorOf(mounted);
    const size = labelled("Size") as HTMLInputElement;
    const font = labelled("Font") as HTMLSelectElement;
    for (let tabs = 0; tabs < 12 && document.activeElement !== size; tabs++) {
      await userEvent.tab();
    }
    expect(document.activeElement).toBe(size);
    await userEvent.keyboard("{Control>}a{/Control}{Meta>}a{/Meta}24{Enter}");
    expect(texts(mounted)[0]?.text?.size).toBe(24);
    await userEvent.tab();
    expect(document.activeElement).toBe(font);
  });

  it("never let the fill of a text be taken away, even when the text has a line", () => {
    const mounted = withText();
    const { app } = mounted;
    app.drawing.update([{ id: "words", style: { fillStyle: "#e03131", strokeStyle: "#000" } }]);
    app.drawing.select(["words"]);
    const fill = [...mounted.root.querySelectorAll<HTMLElement>(".p2d-inspector-row")].find(
      (row) => row.checkVisibility() && row.textContent?.startsWith("Fill"),
    );
    const none = fill?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(none?.checked).toBe(false);
    expect(none?.disabled).toBe(true);
  });

  it("with other shapes, show the fill and the opacity they share, but no line color or width", () => {
    const mounted = withText();
    const { app } = mounted;
    app.drawing.update([
      { id: "frame", d: "M200 200H300V300H200Z", style: { fillStyle: "#ffd43b" } },
    ]);
    app.drawing.select(["words", "frame"]);
    const { inspector, shown, labelled } = inspectorOf(mounted);
    expect(shown(labelled("Opacity"))).toBe(true);
    expect(shown(labelled("Width"))).toBe(false);
    expect(shown(labelled("Size"))).toBe(false);
    const nameOf = (g: Element) => document.getElementById(g.getAttribute("aria-labelledby") ?? "");
    const groups = [...inspector.querySelectorAll('[role="group"]')].filter(shown);
    expect(groups.map((g) => nameOf(g)?.textContent)).toEqual(["Fill"]);
    const none = groups[0]?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(none?.disabled).toBe(true);
  });

  it("use the Japanese words", () => {
    const mounted = withText({ lang: "ja" });
    mounted.app.drawing.select(["words"]);
    const { labelled } = inspectorOf(mounted);
    const font = labelled("書体") as HTMLSelectElement;
    expect(labelled("サイズ")).not.toBeNull();
    expect([...font.options].map((o) => o.text)).toEqual(["ゴシック体", "明朝体", "等幅"]);
    expect(mounted.root.querySelector(".p2d-layer-name")?.textContent).toBe("テキスト");
  });
});

describe("the app with a text, and axe-core", () => {
  for (const theme of ["light", "dark"] as const) {
    for (const lang of ["en", "ja"] as const) {
      for (const width of [1000, 390]) {
        it(`finds no violation with a text selected, ${width}px, ${theme}, ${lang}`, async () => {
          const mounted = withText({ theme, lang }, width);
          if (width < 640) mounted.toggle().click();
          mounted.app.drawing.select(["words"]);
          if (width < 640) openSettings(mounted.root);
          for (const details of mounted.root.querySelectorAll(".p2d-inspector details")) {
            (details as HTMLDetailsElement).open = true;
          }
          expect(await axeViolations(mounted.root)).toEqual([]);
        });
      }
    }

    it(`finds no violation while the text field is open, ${theme}`, async () => {
      const mounted = setup({ theme }, 1000, 700);
      key(mounted.canvas, { key: "t" });
      press(mounted, [0.3, 0.3]);
      await userEvent.keyboard("Hi");
      expect(field(mounted.root)).not.toBeNull();
      expect(await axeViolations(mounted.root)).toEqual([]);
    });
  }
});
