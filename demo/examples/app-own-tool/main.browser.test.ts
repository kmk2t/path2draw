import { penTool } from "path2draw";
import { type AppTool, mountDrawingApp } from "path2draw/ui";
import { describe, expect, it, vi } from "vitest";
import { drawLine, fire, frame, frames, key, setup } from "../../testing/app-main-mount.ts";
import { $, appCanvas, openPage, pixel } from "../../testing/page.ts";
import { axeViolations, later } from "../../testing/ui.ts";
import html from "./index.html?raw";

const toolsOf = () =>
  [...document.querySelectorAll<HTMLInputElement>("#app .p2d-toolbar input")].map((r) => r.value);

/** Draws a line across the middle of the canvas. */
async function lineAcross(canvas: HTMLCanvasElement) {
  fire(canvas, "pointerdown", [0.2, 0.5]);
  fire(canvas, "pointermove", [0.5, 0.5]);
  fire(canvas, "pointerup", [0.8, 0.5]);
  await frames();
}

/** A point of the canvas that many CSS pixels (as many units of a blank drawing) under the middle. */
const below = (canvas: HTMLCanvasElement, pixels: number): [number, number] => [
  0.5,
  0.5 + pixels / canvas.getBoundingClientRect().height,
];

const isRed = ([r, g, b]: readonly number[]) => r! > 200 && g! < 90 && b! < 90;
const isWhite = ([r, g, b]: readonly number[]) => r! > 240 && g! > 240 && b! > 240;
const colorAt = (canvas: HTMLCanvasElement, [fx, fy]: [number, number]) => pixel(canvas, fx, fy);

describe("the page app-own-tool", () => {
  it("has the marker in the toolbar between the pen and the eraser, picked by the key M, and draws 20 wide in the color of the app", async () => {
    openPage(html);
    await import("./main.ts");
    expect(await axeViolations($("#app"))).toEqual([]);
    expect(toolsOf()).toEqual(["pen", "marker", "eraser"]);
    const marker = $("#app .p2d-tool[data-tool='marker']");
    expect(marker.textContent).toBe("Marker");
    expect(marker.title).toBe("Marker (M)");
    expect(marker.querySelector("svg")).not.toBeNull();
    const canvas = appCanvas();
    expect(canvas.dataset.tool).toBe("pen");
    $<HTMLInputElement>('#app .p2d-palette input[value="#e03131"]').click();
    $<HTMLInputElement>('#app .p2d-widths input[value="2"]').click();

    await lineAcross(canvas);
    expect(isRed(colorAt(canvas, below(canvas, 0)))).toBe(true);
    expect(isWhite(colorAt(canvas, below(canvas, 8)))).toBe(true);
    $<HTMLButtonElement>('#app button[aria-label="Clear"]').click();
    await frames();

    key(canvas, { key: "m" });
    expect(canvas.dataset.tool).toBe("marker");
    await lineAcross(canvas);
    expect(isRed(colorAt(canvas, below(canvas, 0)))).toBe(true);
    expect(isRed(colorAt(canvas, below(canvas, 8)))).toBe(true);
    expect(isWhite(colorAt(canvas, below(canvas, 14)))).toBe(true);
  });
});

describe("a tool of your own in the app", () => {
  it("takes a new tool with an id of its own", () => {
    const marker: AppTool = {
      id: "marker",
      paints: true,
      selects: false,
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16"/></svg>',
      label: "Marker",
      key: "m",
      make: () => penTool({ lineWidth: 20 }),
    };
    const { app, root, canvas, tools } = setup({ tools: ["pen", marker] });
    expect(tools()).toEqual(["pen", "marker"]);
    key(root, { key: "m" });
    expect(canvas.dataset.tool).toBe("marker");
    drawLine(canvas);
    expect(app.drawing.get(app.drawing.paths[0] as Path2D)?.style).toMatchObject({
      strokeStyle: app.drawing.color,
      lineWidth: 20,
    });
  });

  it("renders built-in icons and custom () => SVGElement icons as SVG DOM elements", () => {
    const marker: AppTool = {
      id: "marker",
      paints: true,
      selects: false,
      icon: () => {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("data-custom-icon", "true");
        return svg;
      },
      label: "Marker",
      make: () => penTool({ lineWidth: 16 }),
    };
    const { root } = setup({ tools: ["pen", marker] });
    const svgs = root.querySelectorAll(".p2d-icon svg");
    expect(svgs.length).toBeGreaterThan(0);
    expect(root.querySelector('svg[data-custom-icon="true"]')).not.toBeNull();
  });

  it("cleans up DOM, listeners, and ResizeObservers if initialization throws mid-mount", () => {
    const container = frame(800, 600);
    let activeObservers = 0;
    const RealResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class extends RealResizeObserver {
      override observe(target: Element, options?: ResizeObserverOptions): void {
        activeObservers += 1;
        super.observe(target, options);
      }
      override disconnect(): void {
        activeObservers -= 1;
        super.disconnect();
      }
    };
    try {
      const broken: AppTool = {
        id: "broken",
        paints: true,
        selects: false,
        icon: () => {
          throw new Error("icon failed");
        },
        label: "Broken",
        make: () => penTool(),
      };
      expect(() => mountDrawingApp(container, { tools: ["pen", broken] })).toThrow("icon failed");
      expect(container.childElementCount).toBe(0);
      expect(activeObservers).toBe(0);

      expect(() => mountDrawingApp(container, { data: { schema: 99 } as never })).toThrow();
      expect(container.childElementCount).toBe(0);
      expect(activeObservers).toBe(0);
    } finally {
      globalThis.ResizeObserver = RealResizeObserver;
    }
  });

  it("mounts once without calling AppTool.make or ResizeObserver twice when width/height are omitted", () => {
    const container = frame(800, 600);
    let observeCalls = 0;
    const RealResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class extends RealResizeObserver {
      override observe(target: Element, options?: ResizeObserverOptions): void {
        observeCalls += 1;
        super.observe(target, options);
      }
    };
    try {
      const make = vi.fn(() => penTool());
      const app = mountDrawingApp(container, {
        tools: [{ id: "pen", make }, "eraser"],
      });
      later(() => app.destroy());
      expect(make).toHaveBeenCalledTimes(1);
      expect(observeCalls).toBe(3);
    } finally {
      globalThis.ResizeObserver = RealResizeObserver;
    }
  });
});
