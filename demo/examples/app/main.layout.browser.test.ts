import { addShape } from "../../testing/shapes.ts";
/// <reference types="@vitest/browser-playwright" />

import { type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cdp, page, server, userEvent } from "vitest/browser";
import { drawLine, frame, setup } from "../../testing/app-main-mount.ts";
import { later } from "../../testing/ui.ts";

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
      expect(getComputedStyle(root.querySelector(".p2d-toolbar")!).flexDirection).toBe("column");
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
      const chips = [...root.querySelectorAll(".p2d-palette .p2d-chip-face")];
      const swatches = chips.map((el) => style(el, "::before").backgroundImage);
      expect(new Set(swatches).size).toBe(swatches.length);
      expect(style(chips[0] as Element).outlineStyle).toBe("solid");
      expect(style(chips[1] as Element).outlineStyle).toBe("none");
      const width = root.querySelector(".p2d-widths .p2d-chip-face") as Element;
      expect(style(width, "::before").backgroundColor).not.toBe(style(width).backgroundColor);
    });

    it("marks the button of the list of shapes while the list is open", async () => {
      await emulate("active");
      later(() => void emulate("none"));
      const { toggle } = setup({}, 1000);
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
      const clear = button("Erase everything")!;
      const line = [...root.querySelectorAll(".p2d-tool")][1] as HTMLElement;
      const face = line.querySelector(".p2d-tool-face")!;
      const before = [
        getComputedStyle(clear).backgroundColor,
        getComputedStyle(face).backgroundColor,
      ];
      await userEvent.hover(clear);
      expect(getComputedStyle(clear).backgroundColor).not.toBe(before[0]);
      await userEvent.hover(line);
      expect(getComputedStyle(face).backgroundColor).not.toBe(before[1]);
      expect(getComputedStyle(clear).backgroundColor).toBe(before[0]);
    });
  });

  describe("layout", () => {
    const layoutOf = (width: number) => {
      const { part, toggle, side } = setup({}, width);
      const toolbar = getComputedStyle(part(".p2d-toolbar")!);
      return {
        tools: toolbar.flexDirection,
        side: getComputedStyle(side()).position,
        open: toggle().getAttribute("aria-expanded"),
        sideShown: side().checkVisibility(),
      };
    };

    it("puts the tools on the left and the layers on the right from 640px", () => {
      expect(layoutOf(640)).toEqual({
        tools: "column",
        side: "static",
        open: "true",
        sideShown: true,
      });
    });

    it("puts the tools under the canvas and closes the layers below 640px", () => {
      expect(layoutOf(639)).toEqual({
        tools: "row",
        side: "absolute",
        open: "false",
        sideShown: false,
      });
    });

    it("follows the width of its container, not the width of the window", async () => {
      const { container, part, toggle } = setup({}, 900);
      const tools = () => getComputedStyle(part(".p2d-toolbar")!).flexDirection;
      expect(tools()).toBe("column");
      container.style.width = "400px";
      await frames();
      expect(tools()).toBe("row");
      expect(toggle().getAttribute("aria-expanded")).toBe("false");
    });

    it("scrolls the tools sideways on a narrow phone, and nothing reaches past the app", () => {
      const { root, part } = setup({}, 320, 640);
      const toolbar = part(".p2d-toolbar")!;
      expect(getComputedStyle(toolbar).overflowX).toBe("auto");
      const right = root.getBoundingClientRect().right;
      for (const element of root.querySelectorAll(
        ".p2d-app-frame > *, fieldset, .p2d-history, .p2d-export",
      )) {
        expect(element.getBoundingClientRect().right, element.className).toBeLessThanOrEqual(
          right + 0.5,
        );
      }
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

    it("on a wide app with paintPopover: false, the colors and the widths are one column each, as wide as the tools", () => {
      const { root } = setup({ paintPopover: false }, 1000);
      const boxes = (selector: string) =>
        [...root.querySelectorAll<HTMLElement>(selector)].map((e) => e.getBoundingClientRect());
      const tools = boxes(".p2d-tool-face");
      const colors = boxes(".p2d-palette .p2d-chip-face");
      const widths = boxes(".p2d-widths .p2d-chip-face");
      const center = (box: DOMRect) => box.left + box.width / 2;
      for (const box of [...colors, ...widths]) {
        expect(center(box)).toBeCloseTo(center(tools[0] as DOMRect), 0);
      }
      for (const box of widths) expect(box.width).toBeCloseTo((tools[0] as DOMRect).width, 0);
    });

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

      it("wrap onto a second row, none cut off, when the text is 200%", async () => {
        const html = document.documentElement;
        html.style.fontSize = "200%";
        later(() => html.style.removeProperty("font-size"));
        const { root, part } = setup({}, 390, 700);
        await frames();
        const toolbar = part(".p2d-app-tools .p2d-toolbar") as HTMLElement;
        expect(rowsOf(root)).toBeGreaterThan(1);
        expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
        const app = root.getBoundingClientRect();
        for (const face of root.querySelectorAll(".p2d-tool-face")) {
          const box = face.getBoundingClientRect();
          expect(box.left).toBeGreaterThanOrEqual(app.left - 0.5);
          expect(box.right).toBeLessThanOrEqual(app.right + 0.5);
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

const BAND = 60;
const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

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
        const toolFaces = [...root.querySelectorAll<HTMLElement>(".p2d-tool-face")].filter((face) =>
          face.checkVisibility(),
        );
        const paint = root.querySelector<HTMLElement>(".p2d-paint-button")!;
        expect(toolFaces).toHaveLength(tools === SEVEN ? 5 : tools.length);
        for (const face of [...toolFaces, paint]) expect(pressable(face)).toBe(true);

        paint.click();
        await frames();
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
      expect(root.dataset.p2dShort).toBeUndefined();
    });
  }

  it("goes back to the one column when the room grows, and to columns when it shrinks", async () => {
    const { root } = await open(844, 390, NINE_BUTTONS);
    expect(root.dataset.p2dShort).toBeDefined();
    const container = root.parentElement as HTMLElement;
    container.style.height = "1100px";
    await page.viewport(844, 1160);
    await frames();
    expect(root.dataset.p2dShort).toBeUndefined();
    container.style.height = "330px";
    await frames();
    expect(root.dataset.p2dShort).toBeDefined();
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
    it(`puts every control beside the canvas, which keeps the whole height, at ${width}×${height}`, async () => {
      const { root } = await open(width, height + BAND, undefined, true, {});
      expect(root.dataset.p2dLow).toBeDefined();
      const stage = box(root, ".p2d-app-stage");
      const frame = box(root, ".p2d-app-frame");
      expect(stage.height).toBeGreaterThan(frame.height - 20);
      expect(box(root, ".p2d-app-tools").right).toBeLessThanOrEqual(stage.left);
      expect(box(root, ".p2d-app-top").left).toBeGreaterThanOrEqual(stage.right);
      const canvas = box(root, ".p2d-app-canvas");
      expect(canvas.width * canvas.height).toBeGreaterThan(frame.width * frame.height * 0.3);
      const faces = [
        ...root.querySelectorAll<HTMLElement>(
          ".p2d-tool-face, .p2d-tool-more, .p2d-paint-button, .p2d-app-top .p2d-button",
        ),
      ].filter((face) => face.checkVisibility());
      for (const face of faces) {
        expect(pressable(face), face.className).toBe(true);
        expect(face.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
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
      const { root } = await open(width, height, undefined, phone, {});
      expect(root.dataset.p2dLow).toBeUndefined();
      expect(box(root, ".p2d-app-top").bottom).toBeLessThanOrEqual(box(root, ".p2d-app-stage").top);
      const label = root.querySelector<HTMLElement>('.p2d-tool[data-tool="pen"] .p2d-tool-label')!;
      expect(label.getBoundingClientRect().width).toBeGreaterThan(1);
    });
  }

  it("lays out low when the room gets low, and back when it grows", async () => {
    const { root } = await open(1280, 800, undefined, false, {});
    const container = root.parentElement as HTMLElement;
    const toggle = root.querySelector<HTMLElement>(".p2d-app-toggle")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    container.style.height = "400px";
    await frames();
    expect(root.dataset.p2dLow).toBeDefined();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    container.style.height = "800px";
    await frames();
    expect(root.dataset.p2dLow).toBeUndefined();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
  });
});
