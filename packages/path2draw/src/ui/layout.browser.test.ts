import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { later } from "../../testing/ui.ts";
// colocation-ignore: the layout is seen in the whole app: its parts, its stylesheet and the room it is given
import { type DrawingAppOptions, mountDrawingApp } from "./app.ts";

type ToolName = Extract<NonNullable<DrawingAppOptions["tools"]>[number], string>;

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

const SEVEN: ToolName[] = ["pen", "line", "rect", "eraser", "partEraser", "move", "edit"];
const TWO: ToolName[] = ["pen", "eraser"];
const NINE_BUTTONS: DrawingAppOptions["tools"] = (
  ["pen", "line", "rect", "roundRect", "ellipse", "eraser", "partEraser", "move", "edit"] as const
).map((id) => ({ id, group: undefined }));

beforeEach(async () => {
  await page.viewport(1280, 800);
});

afterEach(async () => {
  await page.viewport(414, 896);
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
