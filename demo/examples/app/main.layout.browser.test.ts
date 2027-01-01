import { addShape } from "../../testing/shapes.ts";
/// <reference types="@vitest/browser-playwright" />

import { penTool } from "path2draw";
import { animate } from "path2draw/animate";
import { type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cdp, page, server, userEvent } from "vitest/browser";
import { drawLine, frame, setup } from "../../testing/app-main-mount.ts";
import { measurePaperWith, paperBox } from "../../testing/paper.ts";
import { later } from "../../testing/ui.ts";

const BAND = 60;
const PAPER = { width: 800, height: 600 };

describe("the app", () => {
  describe("the CSS", () => {
    const sheetsIn = (root: Document | ShadowRoot) =>
      [...root.adoptedStyleSheets].filter((s) =>
        [...s.cssRules].some((r) => r.cssText.startsWith("@layer path2draw-ui")),
      ).length + root.querySelectorAll("style[data-path2draw-ui]").length;

    it("is put into the page once, also for two apps", () => {
      const a = setup();
      setup();
      expect(sheetsIn(document)).toBe(1);
      expect(getComputedStyle(a.root).display).toBe("flex");
      a.app.destroy();
      expect(sheetsIn(document)).toBe(1);
    });

    it("is put into the shadow root that holds the app, once", () => {
      const host = frame(800);
      const shadow = host.attachShadow({ mode: "open" });
      const container = frame(800, 600, shadow);
      const app = mountDrawingApp(container, {});
      later(() => app.destroy());
      const second = mountDrawingApp(frame(400, 400, shadow), {});
      later(() => second.destroy());
      expect(sheetsIn(shadow)).toBe(1);
      const root = container.querySelector<HTMLElement>(".p2d-app")!;
      expect(getComputedStyle(root).display).toBe("flex");
      expect(getComputedStyle(root.querySelector(".p2d-app-frame")!).display).toBe("grid");
    });

    it("works on a page whose Content Security Policy is style-src 'self'", async () => {
      const iframe = document.createElement("iframe");
      iframe.style.cssText = "position:fixed;left:0;top:0;width:800px;height:600px;border:0";
      iframe.srcdoc =
        '<!doctype html><meta http-equiv="Content-Security-Policy" content="style-src \'self\'"><body><div id="app"></div></body>';
      const loaded = new Promise((r) => iframe.addEventListener("load", r, { once: true }));
      document.body.append(iframe);
      later(() => iframe.remove());
      await loaded;
      const doc = iframe.contentDocument!;
      const blocked = doc.createElement("style");
      blocked.textContent = "body { display: flex }";
      doc.head.append(blocked);
      expect(iframe.contentWindow!.getComputedStyle(doc.body).display).toBe("block");
      const container = doc.querySelector<HTMLElement>("#app")!;
      container.style.height = "500px";
      const app = mountDrawingApp(container, {});
      later(() => app.destroy());
      const root = container.querySelector<HTMLElement>(".p2d-app")!;
      expect(iframe.contentWindow!.getComputedStyle(root).display).toBe("flex");
      expect(root.querySelector("canvas")!.getBoundingClientRect().height).toBeGreaterThan(100);

      await new Promise((r) => setTimeout(r, 20));
      const violations: SecurityPolicyViolationEvent[] = [];
      const onViolation = (event: SecurityPolicyViolationEvent) => violations.push(event);
      doc.addEventListener("securitypolicyviolation", onViolation);
      later(() => doc.removeEventListener("securitypolicyviolation", onViolation));
      const shape = addShape(app.drawing, "M20 20L100 100", { strokeStyle: "#000", lineWidth: 2 });
      app.drawing.select([shape]);
      root.dispatchEvent(
        new KeyboardEvent("keydown", { key: "]", bubbles: true, cancelable: true }),
      );
      await new Promise((r) => setTimeout(r, 50));
      expect(violations).toEqual([]);
    });
  });

  describe.runIf(server.browser === "chromium")("in forced colors (Windows high contrast)", () => {
    const emulate = (value: "active" | "none") =>
      cdp().send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value }] });

    it("tells the tool, the color, and the width that are picked from the others", async () => {
      await emulate("active");
      later(() => void emulate("none"));
      const { root } = setup({}, 1000);
      const style = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo);
      const tools = [...root.querySelectorAll(".p2d-tool-face")].map(
        (el) => `${style(el).backgroundColor}|${style(el).color}`,
      );
      expect(tools[0]).not.toBe(tools[1]);
      const chips = [...root.querySelectorAll(".p2d-palette .p2d-chip-face:not(.p2d-inspector *)")];
      const swatches = chips.map((el) => style(el, "::before").backgroundImage);
      expect(new Set(swatches).size).toBe(swatches.length);
      expect(style(chips[0] as Element).outlineStyle).toBe("solid");
      expect(style(chips[1] as Element).outlineStyle).toBe("none");
      const width = root.querySelector(
        ".p2d-widths .p2d-chip-face:not(.p2d-inspector *)",
      ) as Element;
      expect(style(width, "::before").backgroundColor).not.toBe(style(width).backgroundColor);
    });

    it("marks the button of the list of shapes while the list is open", async () => {
      await emulate("active");
      later(() => void emulate("none"));
      const { toggle } = setup({}, 1000);
      toggle().click();
      expect(toggle().getAttribute("aria-expanded")).toBe("true");
      expect(getComputedStyle(toggle()).outlineStyle).toBe("solid");
      toggle().click();
      expect(toggle().getAttribute("aria-expanded")).toBe("false");
      expect(getComputedStyle(toggle()).outlineStyle).toBe("none");
    });
  });

  describe.runIf(server.browser === "chromium")("under a mouse", () => {
    it("changes the background of a button and of a tool that is not picked under the pointer", async () => {
      const { root, canvas, button } = setup({}, 1000);
      drawLine(canvas);
      const undo = button("Undo")!;
      const line = [...root.querySelectorAll(".p2d-tool")][1] as HTMLElement;
      const face = line.querySelector(".p2d-tool-face")!;
      const before = [
        getComputedStyle(undo).backgroundColor,
        getComputedStyle(face).backgroundColor,
      ];
      await userEvent.hover(undo);
      expect(getComputedStyle(undo).backgroundColor).not.toBe(before[0]);
      await userEvent.hover(line);
      expect(getComputedStyle(face).backgroundColor).not.toBe(before[1]);
      expect(getComputedStyle(undo).backgroundColor).toBe(before[0]);
    });
  });

  describe("layout", () => {
    for (const width of [640, 639]) {
      it(`puts the tools under the paper and starts with the layers closed at ${width}px`, () => {
        const { part, toggle, side } = setup(PAPER, width);
        const stage = part(".p2d-app-stage")!.getBoundingClientRect();
        expect(part(".p2d-app-top")!.getBoundingClientRect().bottom).toBeLessThanOrEqual(stage.top);
        expect(part(".p2d-app-controls")!.getBoundingClientRect().top).toBeGreaterThanOrEqual(
          stage.bottom,
        );
        expect(toggle().getAttribute("aria-expanded")).toBe("false");
        expect(side().checkVisibility()).toBe(false);
        toggle().click();
        expect(getComputedStyle(side()).position).toBe(width < 640 ? "absolute" : "static");
      });
    }

    it("opens the layers beside the canvas on a wide app, and fits the paper into what is left", async () => {
      const { canvas, part, toggle, side } = setup({ width: 800, height: 600 }, 1000, 800);
      await frames();
      const before = paperBox(canvas);
      toggle().click();
      await frames();
      const stage = part(".p2d-app-stage")!.getBoundingClientRect();
      const paper = paperBox(canvas);
      expect(side().getBoundingClientRect().left).toBeGreaterThanOrEqual(stage.right);
      expect(paper.width).toBeLessThan(before.width);
      expect(inside(paper, stage)).toBe(true);
      toggle().click();
      await frames();
      expect(paperBox(canvas).width).toBeCloseTo(before.width, 0);
    });

    it("follows the width of its container, not the width of the window: the layers that were open close below 640px", async () => {
      const { container, toggle, side } = setup({}, 900);
      toggle().click();
      container.style.width = "400px";
      await frames();
      expect(toggle().getAttribute("aria-expanded")).toBe("false");
      expect(side().checkVisibility()).toBe(false);
    });

    for (const labels of ["en", "ja"] as const) {
      it(`fits the tools in a 328px app, each name inside its button (${labels})`, () => {
        const { root, part } = setup({ lang: labels }, 328, 640);
        const toolbar = part(".p2d-toolbar")!;
        expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
        for (const face of root.querySelectorAll<HTMLElement>(".p2d-tool-face")) {
          const name = face.querySelector(".p2d-tool-label")!.getBoundingClientRect();
          const button = face.getBoundingClientRect();
          expect(name.left, face.textContent!).toBeGreaterThanOrEqual(button.left);
          expect(name.right, face.textContent!).toBeLessThanOrEqual(button.right);
        }
      });
    }

    for (const [name, width, height] of [
      ["a wide app", 1000, 640],
      ["a phone", 390, 844],
    ] as const) {
      it(`with paintPopover: false, the colors and the widths are over the tools, in ${name}`, () => {
        const { root, part } = setup({ paintPopover: false }, width, height);
        const boxes = (selector: string) =>
          [...root.querySelectorAll<HTMLElement>(selector)].map((e) => e.getBoundingClientRect());
        const tools = part(".p2d-app-tools")!.getBoundingClientRect();
        const app = root.getBoundingClientRect();
        const colors = boxes(".p2d-palette .p2d-chip-face:not(.p2d-inspector *)");
        const widths = boxes(".p2d-widths .p2d-chip-face:not(.p2d-inspector *)");
        expect(widths).toHaveLength(3);
        for (const box of [...colors, ...widths]) {
          expect(box.bottom).toBeLessThanOrEqual(tools.top);
          expect(inside(box, app)).toBe(true);
        }
        for (const box of widths) {
          expect(box.width).toBeGreaterThanOrEqual(32);
          expect(box.height).toBeGreaterThanOrEqual(32);
        }
      });
    }

    describe("the tools on a phone", () => {
      const rowsOf = (root: HTMLElement) => {
        const faces = [...root.querySelectorAll(".p2d-tool-face")].filter((face) =>
          face.checkVisibility(),
        );
        return new Set(faces.map((face) => Math.round(face.getBoundingClientRect().top))).size;
      };

      it("are in one row at the usual text size", () => {
        const { root, part } = setup({}, 390, 700);
        const toolbar = part(".p2d-app-tools .p2d-toolbar") as HTMLElement;
        expect(rowsOf(root)).toBe(1);
        expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
      });

      it("wrap onto a second row with the text at 200%, and so does the top bar: nothing is cut off", async () => {
        const html = document.documentElement;
        html.style.fontSize = "200%";
        later(() => html.style.removeProperty("font-size"));
        const { root, part } = setup({}, 390, 700);
        await frames();
        const toolbar = part(".p2d-app-tools .p2d-toolbar") as HTMLElement;
        expect(rowsOf(root)).toBeGreaterThan(1);
        expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
        const app = root.getBoundingClientRect();
        const top = buttonsWithoutMore(root).filter((button) => button.closest(".p2d-app-top"));
        expect(
          new Set(top.map((b) => Math.round(b.getBoundingClientRect().top))).size,
        ).toBeGreaterThan(1);
        for (const button of buttonsWithoutMore(root)) {
          expect(inside(button.getBoundingClientRect(), app), nameOf(button)).toBe(true);
          expect(button.scrollWidth, nameOf(button)).toBeLessThanOrEqual(button.clientWidth + 1);
        }
      });
    });

    it("puts the paper on a desk of its own color, so a drawing of another shape shows its edges", () => {
      const { root, part } = setup({ width: 300, height: 600 }, 1000, 600);
      const stage = getComputedStyle(part(".p2d-app-stage")!).backgroundColor;
      const page = getComputedStyle(root).backgroundColor;
      expect(stage).not.toBe(page);
      expect(getComputedStyle(part(".p2d-app-paper")!, "::after").boxShadow).not.toBe("none");
    });
  });
});

const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

const inside = (box: DOMRect, room: DOMRect) =>
  box.left >= room.left - 0.5 &&
  box.right <= room.right + 0.5 &&
  box.top >= room.top - 0.5 &&
  box.bottom <= room.bottom + 0.5;
const overlap = (a: DOMRect, b: DOMRect) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

const GROUPS = ".p2d-history, .p2d-zoom, .p2d-app-files, .p2d-app-controls";
const buttonsWithoutMore = (root: HTMLElement) =>
  [
    ...root.querySelectorAll<HTMLElement>(
      ".p2d-tool-face, .p2d-paint-button, .p2d-app-top .p2d-button",
    ),
  ].filter((button) => button.checkVisibility());
const nameOf = (button: HTMLElement) => button.ariaLabel ?? button.textContent ?? "";

async function open(
  width: number,
  height: number,
  tools?: DrawingAppOptions["tools"],
  phone = true,
  options: DrawingAppOptions = { layers: false },
) {
  await page.viewport(width, height);
  const band = phone ? BAND : 0;
  const container = document.createElement("div");
  container.style.cssText = `position:fixed;left:0;top:${band}px;width:${width}px;height:${height - band}px${phone ? ";--p2d-target:44px" : ""}`;
  document.body.append(container);
  const app = mountDrawingApp(container, { tools, ...options });
  later(() => {
    app.destroy();
    container.remove();
  });
  await frames();
  const root = container.querySelector<HTMLElement>(".p2d-app")!;
  const chips = (group: string) =>
    [...root.querySelectorAll<HTMLElement>(`.${group} .p2d-chip`)].map(
      (chip) => chip.querySelector<HTMLElement>(".p2d-chip-face")!,
    );
  const radios = (group: string) => [
    ...root.querySelectorAll<HTMLInputElement>(`.${group} input[type=radio]`),
  ];
  return { app, root, chips, radios };
}

function pressable(face: HTMLElement): boolean {
  const { left, top, width, height } = face.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false;
  const hit = document.elementFromPoint(x, y);
  return hit !== null && face.contains(hit);
}

function cornerPressReachesTheTool(more: HTMLElement): boolean {
  const { right, bottom, width, height } = more.getBoundingClientRect();
  const hit = document.elementFromPoint(right - width / 5, bottom - height / 5);
  const tool = hit?.closest(".p2d-tool");
  return !!tool && !!more.parentElement?.contains(tool);
}

type ToolName = Extract<NonNullable<DrawingAppOptions["tools"]>[number], string>;
const SEVEN: ToolName[] = ["pen", "line", "rect", "eraser", "partEraser", "move", "edit"];
const TWO: ToolName[] = ["pen", "eraser"];
const NINE_BUTTONS: DrawingAppOptions["tools"] = (
  ["pen", "line", "rect", "roundRect", "ellipse", "eraser", "partEraser", "move", "edit"] as const
).map((id) => ({ id, group: undefined }));

beforeEach(async () => {
  await page.viewport(1280, 800);
});

afterEach(async () => {
  await page.viewport(1280, 800);
});

describe("mountDrawingApp in a phone held sideways", () => {
  for (const [width, height] of [
    [844, 390],
    [667, 375],
  ] as const) {
    for (const [name, tools] of [
      ["seven tools", SEVEN],
      ["two tools", TWO],
    ] as const) {
      it(`shows every tool, color and width, and you can press them, at ${width}×${height} with ${name}`, async () => {
        const { app, root, chips, radios } = await open(width, height, tools);
        expect(root.dataset.p2dLow).toBeDefined();
        const toolFaces = [...root.querySelectorAll<HTMLElement>(".p2d-tool-face")].filter((face) =>
          face.checkVisibility(),
        );
        const paint = root.querySelector<HTMLElement>(".p2d-paint-button")!;
        expect(toolFaces).toHaveLength(tools === SEVEN ? 5 : tools.length);
        for (const face of [...toolFaces, paint]) expect(pressable(face)).toBe(true);

        paint.click();
        await frames();
        const panel = root.querySelector(".p2d-paint-panel")!.getBoundingClientRect();
        expect(panel.top).toBeGreaterThanOrEqual(0);
        expect(panel.bottom).toBeLessThanOrEqual(height);
        const colors = chips("p2d-palette");
        const widths = chips("p2d-widths");
        expect(colors).toHaveLength(5 + 1);
        expect(widths).toHaveLength(3);
        for (const face of [...colors, ...widths]) expect(pressable(face)).toBe(true);

        const last = radios("p2d-palette").length - 1;
        colors[last]?.click();
        expect(radios("p2d-palette")[last]?.checked).toBe(true);
        expect(app.drawing.color).toBe(radios("p2d-palette")[last]?.value);
        widths[0]?.click();
        expect(radios("p2d-widths")[0]?.checked).toBe(true);
        expect(app.drawing.lineWidth).toBe(Number(radios("p2d-widths")[0]?.value));
      });
    }
  }

  it("leaves the canvas room to draw at 844×390", async () => {
    const { root } = await open(844, 390);
    const stage = root.querySelector<HTMLElement>(".p2d-app-stage")!.getBoundingClientRect();
    expect(stage.width).toBeGreaterThan(400);
    expect(stage.height).toBeGreaterThan(200);
  });

  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ] as const) {
    it(`keeps the one column where the controls fit, at ${width}×${height}`, async () => {
      const { root } = await open(width, height, SEVEN, false);
      expect(root.querySelector("[data-p2d-short]")).toBeNull();
    });
  }

  it("goes back to the one column when the room grows, and to columns when it shrinks", async () => {
    const { root } = await open(844, 390, NINE_BUTTONS);
    const controls = root.querySelector<HTMLElement>(".p2d-app-controls")!;
    expect(controls.dataset.p2dShort).toBeDefined();
    const container = root.parentElement as HTMLElement;
    container.style.height = "1100px";
    await page.viewport(844, 1160);
    await frames();
    expect(controls.dataset.p2dShort).toBeUndefined();
    container.style.height = "330px";
    await frames();
    expect(controls.dataset.p2dShort).toBeDefined();
  });
});

describe("mountDrawingApp in a low and wide room", () => {
  const box = (root: HTMLElement, selector: string) =>
    root.querySelector<HTMLElement>(selector)!.getBoundingClientRect();

  for (const [width, height] of [
    [844, 390],
    [667, 375],
    [568, 320],
  ] as const) {
    it(`puts every control beside the paper, which keeps the whole height, at ${width}×${height}`, async () => {
      const { root } = await open(width, height + BAND, undefined, true, PAPER);
      expect(root.dataset.p2dLow).toBeDefined();
      const stage = box(root, ".p2d-app-stage");
      const frame = box(root, ".p2d-app-frame");
      expect(stage.height).toBeGreaterThan(frame.height - 20);
      expect(box(root, ".p2d-app-tools").right).toBeLessThanOrEqual(stage.left);
      expect(box(root, ".p2d-app-top").left).toBeGreaterThanOrEqual(stage.right);
      const canvas = box(root, ".p2d-app-canvas");
      expect(canvas.width * canvas.height).toBeGreaterThan(frame.width * frame.height * 0.3);
      for (const button of buttonsWithoutMore(root)) {
        expect(pressable(button), nameOf(button)).toBe(true);
        expect(button.getBoundingClientRect().height, nameOf(button)).toBeGreaterThanOrEqual(44);
        expect(button.getBoundingClientRect().width, nameOf(button)).toBeGreaterThanOrEqual(44);
      }
      for (const more of root.querySelectorAll<HTMLButtonElement>(".p2d-tool-more")) {
        expect(cornerPressReachesTheTool(more), nameOf(more)).toBe(true);
      }
    });
  }

  it("shows the tools by their icons, and keeps their names for the screen readers", async () => {
    const { root } = await open(844, 390 + BAND);
    const pen = root.querySelector<HTMLElement>('.p2d-tool[data-tool="pen"]')!;
    const label = pen.querySelector<HTMLElement>(".p2d-tool-label")!;
    expect(label.getBoundingClientRect().width).toBeLessThanOrEqual(1);
    expect(pen.textContent).toContain("Pen");
  });

  it("keeps the layers closed, and opens them over the canvas", async () => {
    const { root } = await open(844, 390 + BAND, undefined, true, {});
    const toggle = root.querySelector<HTMLElement>(".p2d-app-toggle")!;
    const side = root.querySelector<HTMLElement>(".p2d-app-side")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(side.checkVisibility()).toBe(false);
    const before = box(root, ".p2d-app-stage");
    toggle.click();
    await frames();
    expect(side.checkVisibility()).toBe(true);
    expect(side.getAttribute("role")).toBe("dialog");
    expect(getComputedStyle(side).position).toBe("absolute");
    expect(box(root, ".p2d-app-stage")).toEqual(before);
    expect(pressable(root.querySelector<HTMLElement>(".p2d-layers-close")!)).toBe(true);
  });

  for (const [width, height, phone] of [
    [390, 844, true],
    [1280, 800, false],
    [1280, 560, false],
  ] as const) {
    it(`keeps the bar on top and the names of the tools at ${width}×${height}`, async () => {
      const { root } = await open(width, height, undefined, phone, PAPER);
      expect(root.dataset.p2dLow).toBeUndefined();
      expect(box(root, ".p2d-app-top").bottom).toBeLessThanOrEqual(box(root, ".p2d-app-stage").top);
      const label = root.querySelector<HTMLElement>('.p2d-tool[data-tool="pen"] .p2d-tool-label')!;
      expect(label.getBoundingClientRect().width).toBeGreaterThan(1);
    });
  }

  it("lays out low when the room gets low, and back when it grows", async () => {
    const { root } = await open(1280, 800, undefined, false, PAPER);
    const container = root.parentElement as HTMLElement;
    const toggle = root.querySelector<HTMLElement>(".p2d-app-toggle")!;
    toggle.click();
    container.style.height = "400px";
    await frames();
    expect(root.dataset.p2dLow).toBeDefined();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    container.style.height = "800px";
    await frames();
    expect(root.dataset.p2dLow).toBeUndefined();
    expect(box(root, ".p2d-app-top").bottom).toBeLessThanOrEqual(box(root, ".p2d-app-stage").top);
  });
});

describe("mountDrawingApp on a narrow phone", () => {
  for (const lang of ["en", "ja"] as const) {
    for (const [width, height] of [
      [320, 640],
      [344, 740],
      [360, 740],
      [390, 844],
    ] as const) {
      it(`has every tool and the color in one row, 44px at least, and nothing overlaps, at ${width}px (${lang})`, async () => {
        const { root } = await open(width, height + BAND, undefined, true, { lang });
        const app = root.getBoundingClientRect();
        const buttons = buttonsWithoutMore(root);
        const row = buttons.filter((button) => button.closest(".p2d-app-controls"));
        expect(row).toHaveLength(6 + 1);
        expect(new Set(row.map((b) => Math.round(b.getBoundingClientRect().top))).size).toBe(1);
        for (const button of buttons) {
          const at = button.getBoundingClientRect();
          expect(at.width, nameOf(button)).toBeGreaterThanOrEqual(44);
          expect(at.height, nameOf(button)).toBeGreaterThanOrEqual(44);
          expect(inside(at, app), nameOf(button)).toBe(true);
          expect(pressable(button), nameOf(button)).toBe(true);
        }
        for (const more of root.querySelectorAll<HTMLButtonElement>(".p2d-tool-more")) {
          expect(cornerPressReachesTheTool(more), nameOf(more)).toBe(true);
        }
        const groups = [...root.querySelectorAll(GROUPS)].map((group) =>
          group.getBoundingClientRect(),
        );
        expect(groups).toHaveLength(4);
        for (const [i, a] of groups.entries()) {
          for (const b of groups.slice(i + 1)) expect(overlap(a, b)).toBe(false);
        }
      });
    }
  }

  for (const lang of ["en", "ja"] as const) {
    for (const [width, rows, animated] of [
      [320, 1, false],
      [390, 1, false],
      [320, 1, true],
      [344, 1, true],
      [360, 1, true],
      [375, 1, true],
      [390, 1, true],
      [430, 1, true],
    ] as const) {
      const app = animated ? "an app with Play" : "an app";
      it(`shows New page on top of ${app}, in ${rows} row, at ${width}px (${lang})`, async () => {
        const options = animated ? { lang, animate } : { lang };
        const { root } = await open(width, 700 + BAND, undefined, true, options);
        const bounds = root.getBoundingClientRect();
        const top = buttonsWithoutMore(root).filter((button) => button.closest(".p2d-app-top"));
        const name = lang === "ja" ? "新しいページ" : "New page";
        expect(top.map((button) => button.getAttribute("aria-label"))).toContain(name);
        expect(new Set(top.map((b) => Math.round(b.getBoundingClientRect().top))).size).toBe(rows);
        for (const button of top) {
          const at = button.getBoundingClientRect();
          expect(at.width, nameOf(button)).toBeGreaterThanOrEqual(
            animated && width < 354 ? Math.floor((width - 8) / 8) : 44,
          );
          expect(at.height, nameOf(button)).toBeGreaterThanOrEqual(44);
          expect(inside(at, bounds), nameOf(button)).toBe(true);
          expect(pressable(button), nameOf(button)).toBe(true);
        }
      });
    }
  }

  it("keeps New page and Play in one row at 360px where the words under the buttons are wider", async () => {
    const { root } = await open(360, 700 + BAND, undefined, true, { lang: "en", animate });
    for (const caption of root.querySelectorAll<HTMLElement>(".p2d-app-top .p2d-caption")) {
      Object.assign(caption.style, { display: "block", width: "40px" });
    }
    const top = buttonsWithoutMore(root).filter((button) => button.closest(".p2d-app-top"));
    expect(new Set(top.map((b) => Math.round(b.getBoundingClientRect().top))).size).toBe(1);
  });

  it("keeps the names of Image and Save for the screen readers where there is no room for the words", async () => {
    for (const [width, shown] of [
      [320, false],
      [390, true],
    ] as const) {
      const { root } = await open(width, 700, undefined, true, {});
      for (const [selector, name] of [
        [".p2d-insert button", "Insert image"],
        [".p2d-export > button", "Save"],
      ] as const) {
        const button = root.querySelector<HTMLElement>(selector)!;
        expect(button.ariaLabel).toBe(name);
        expect(button.querySelector(".p2d-caption")!.getBoundingClientRect().width > 1).toBe(shown);
      }
    }
  });
});

describe("the paper of 800 × 600 is shown whole, clear of the tools", () => {
  for (const [name, width, height, at, phone] of [
    ["on a wide screen", 1280, 800, [896, 672], false],
    ["on a phone", 390, 844, [374, 280], true],
    ["on a phone of 320px", 320, 640, [304, 228], true],
    ["on a phone held sideways", 844, 390, [520, 390], true],
    ["in a small dialog", 400, 480, [384, 288], false],
  ] as const) {
    it(`${name}, ${width}×${height}`, async () => {
      const band = phone ? BAND : 0;
      const { app, root } = await open(width, height + band, undefined, phone, {
        width: 800,
        height: 600,
      });
      const canvas = root.querySelector<HTMLCanvasElement>(".p2d-app-canvas")!;
      measurePaperWith(canvas, app.drawing);
      const paper = paperBox(canvas);
      expect(Math.round(paper.width)).toBeGreaterThanOrEqual(at[0]);
      expect(Math.round(paper.height)).toBeGreaterThanOrEqual(at[1]);
      expect(inside(paper, root.getBoundingClientRect())).toBe(true);
      for (const group of root.querySelectorAll<HTMLElement>(GROUPS)) {
        expect(overlap(paper, group.getBoundingClientRect()), group.className).toBe(false);
      }
    });
  }
});

describe("mountDrawingApp without some of its parts", () => {
  const marker = {
    id: "marker",
    paints: true,
    selects: false,
    icon: '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 20h16"/></svg>',
    label: "Highlighter pen",
    make: () => penTool({ lineWidth: 20 }),
  };
  const CASES: [string, DrawingAppOptions][] = [
    ["only the pen", { tools: ["pen"] }],
    ["no undo and no clear", { undo: false, clear: false }],
    ["nothing to insert, save or list", { export: false, insertImage: false, layers: false }],
    ["no zoom", { zoom: false }],
    [
      "nothing in the top bar",
      { undo: false, clear: false, zoom: false, export: false, insertImage: false, layers: false },
    ],
    ["the colors laid out", { paintPopover: false }],
    ["no colors and no widths", { colors: false, lineWidths: false }],
    ["a tool of the page", { tools: ["pen", marker, "eraser"] }],
    [
      "no tool to choose between, colors or widths",
      { tools: ["pen"], colors: false, lineWidths: false },
    ],
  ];
  for (const [name, options] of CASES) {
    it(`has no empty surface, and every button in reach: ${name}`, async () => {
      for (const [width, height, phone] of [
        [1280, 800, false],
        [390, 844, true],
        [320, 640 + BAND, true],
      ] as const) {
        const { root } = await open(width, height, undefined, phone, options);
        const app = root.getBoundingClientRect();
        for (const group of root.querySelectorAll<HTMLElement>(`${GROUPS}, .p2d-app-top`)) {
          const shown = [...group.querySelectorAll("button, input")].filter((c) =>
            c.checkVisibility(),
          );
          expect(shown.length, group.className).toBeGreaterThan(0);
          expect(inside(group.getBoundingClientRect(), app), group.className).toBe(true);
        }
        for (const button of buttonsWithoutMore(root)) {
          expect(inside(button.getBoundingClientRect(), app), nameOf(button)).toBe(true);
          expect(pressable(button), nameOf(button)).toBe(true);
        }
      }
    });
  }
});

// Safari goes to the buttons with Option + Tab only, unless a setting of the Mac says otherwise
describe.skipIf(server.browser === "webkit")("the Tab key", () => {
  it("goes through the top bar, the tools and the color, in the order they are seen", async () => {
    const { app, canvas, root } = setup({ width: 800, height: 600 }, 1280, 800);
    drawLine(canvas);
    drawLine(canvas);
    app.drawing.undo();
    app.drawing.select([app.drawing.shapes[0]!.id]);
    root.focus();
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      await userEvent.tab();
      const at = document.activeElement as HTMLElement;
      if (!root.contains(at)) break;
      seen.push(at.matches(".p2d-toolbar input") ? "tool" : (at.ariaLabel ?? at.textContent ?? ""));
    }
    const order = [
      "Undo",
      "Redo",
      "New page",
      "Zoom 100%",
      "Insert image",
      "Save",
      "Layers",
      "tool",
      "Color and width",
    ];
    expect(seen.filter((name) => order.includes(name))).toEqual(order);
  });
});
// 時間を測るための一時的な行
