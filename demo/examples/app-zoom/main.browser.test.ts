import type { DrawingAppOptions } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { inApp, LINE, stroke, THEMES } from "../../testing/app-toolbar-app.ts";
import { $, frames, key, openPage } from "../../testing/page.ts";
import { shapeOf } from "../../testing/shapes.ts";
import { axeViolations } from "../../testing/ui.ts";
import html from "./index.html?raw";

function setup(options: DrawingAppOptions = {}, width = 1000, height = 600) {
  const made = inApp(options, width, height);
  const zoomButton = (name: string) =>
    made.root.querySelector<HTMLButtonElement>(`.p2d-zoom button[aria-label^="${name}"]`);
  const status = () => made.root.querySelector(".p2d-zoom [aria-live]")?.textContent;
  const keyOn = (target: EventTarget, name: string) => key({ key: name, composed: true }, target);
  return { ...made, zoomButton, status, keyOn };
}

const click = (b: HTMLButtonElement | null) => (b as HTMLButtonElement).click();
const wheel = (canvas: HTMLCanvasElement) =>
  canvas.dispatchEvent(
    new WheelEvent("wheel", { ctrlKey: true, deltaY: -200, bubbles: true, cancelable: true }),
  );

async function selectedShape({ app, canvas }: ReturnType<typeof setup>) {
  await stroke(canvas, LINE);
  const path = app.drawing.shapes[0]?.id as string;
  app.drawing.select([path]);
  return path;
}

describe("the page app-zoom", () => {
  it("has a zoom bar that zooms the app, and mounts the app again without it", async () => {
    expect(openPage(html)).toBeNull();
    await import("./main.ts");
    const zoomIn = () => $<HTMLButtonElement>('.p2d-zoom button[aria-label^="Zoom in"]');
    const reset = () => $<HTMLButtonElement>('.p2d-zoom button[aria-label^="Back to 100%"]');
    expect(reset().dataset.zoom).toBe("100%");
    zoomIn().click();
    expect(reset().dataset.zoom).toBe("125%");

    const noZoom = $<HTMLInputElement>("#no-zoom");
    noZoom.click();
    await frames();
    expect(document.querySelectorAll(".p2d-app")).toHaveLength(1);
    expect(document.querySelector(".p2d-zoom")).toBeNull();

    noZoom.click();
    await frames();
    expect(reset().dataset.zoom).toBe("100%");
  });
});

describe("the zoom bar", () => {
  it("zooms by 1.25 and goes back to 100%, and the percentage is read aloud", () => {
    const { app, zoomButton, status } = setup();
    expect(zoomButton("Back to 100%")?.dataset.zoom).toBe("100%");
    click(zoomButton("Zoom in"));
    expect(app.drawing.view.zoom).toBe(1.25);
    expect(zoomButton("Back to 100%")?.dataset.zoom).toBe("125%");
    expect(zoomButton("Back to 100%")?.getAttribute("aria-label")).toBe("Back to 100% 125%");
    expect(status()).toBe("125%");
    click(zoomButton("Zoom in"));
    click(zoomButton("Zoom in"));
    expect(zoomButton("Back to 100%")?.dataset.zoom).toBe("195%");
    click(zoomButton("Zoom out"));
    expect(app.drawing.view.zoom).toBe(1.5625);
    click(zoomButton("Back to 100%"));
    expect(app.drawing.view.zoom).toBe(1);
    expect(status()).toBe("100%");
  });

  it("follows a zoom that the page sets, and a sheet stops at 1 and 8", () => {
    const { app, zoomButton } = setup({ width: 800, height: 500 });
    app.drawing.changeCanvas({ zoom: 2 });
    expect(zoomButton("Back to 100%")?.dataset.zoom).toBe("200%");
    for (let i = 0; i < 20; i++) click(zoomButton("Zoom in"));
    expect(app.drawing.view.zoom).toBe(8);
    expect(zoomButton("Back to 100%")?.dataset.zoom).toBe("800%");
    for (let i = 0; i < 30; i++) click(zoomButton("Zoom out"));
    expect(app.drawing.view.zoom).toBe(1);
  });

  it("uses the words of lang", () => {
    const { zoomButton } = setup({ lang: "ja" });
    expect(zoomButton("拡大")).not.toBeNull();
    expect(zoomButton("縮小")).not.toBeNull();
    expect(zoomButton("100% に戻す")).not.toBeNull();
  });

  it("is disabled while the app is", () => {
    const { app, zoomButton } = setup();
    app.disabled = true;
    expect(zoomButton("Zoom in")?.disabled).toBe(true);
    app.disabled = false;
    expect(zoomButton("Zoom in")?.disabled).toBe(false);
  });

  it("sits over the canvas with a 36px button at least, in the corner that fits the width", () => {
    for (const [width, corner] of [
      [1000, "bottom"],
      [390, "top"],
    ] as const) {
      const { root, canvas } = setup({}, width, 600);
      const bar = root.querySelector(".p2d-zoom") as HTMLElement;
      const paper = canvas.getBoundingClientRect();
      const at = bar.getBoundingClientRect();
      expect(Math.abs(at.right - paper.right)).toBeLessThan(12);
      expect(
        Math.abs(corner === "top" ? at.top - paper.top : paper.bottom - at.bottom),
      ).toBeLessThan(12);
      for (const b of bar.querySelectorAll("button")) {
        expect(b.getBoundingClientRect().height).toBeGreaterThanOrEqual(36);
        expect(b.getBoundingClientRect().width).toBeGreaterThanOrEqual(36);
      }
    }
  });

  it("has no bar, no zoom keys and no gestures with zoom: false", () => {
    const { app, root, canvas, keyOn } = setup({ zoom: false, width: 800, height: 500 });
    expect(root.querySelector(".p2d-zoom")).toBeNull();
    expect(keyOn(root, "+").defaultPrevented).toBe(false);
    wheel(canvas);
    expect(app.drawing.view.zoom).toBe(1);
  });

  it("zooms with a Ctrl + wheel by default", () => {
    const { app, canvas } = setup();
    wheel(canvas);
    expect(app.drawing.view.zoom).toBeGreaterThan(1);
  });
});

describe("the zoom keys", () => {
  it("zoom in, out and back to 100% while the focus is in the app", () => {
    const { app, root, keyOn } = setup();
    expect(keyOn(root, "+").defaultPrevented).toBe(true);
    expect(app.drawing.view.zoom).toBe(1.25);
    keyOn(root, "-");
    expect(app.drawing.view.zoom).toBe(1);
    keyOn(root, "+");
    keyOn(root, "0");
    expect(app.drawing.view.zoom).toBe(1);
  });

  it("do nothing in the fields of the inspector", async () => {
    const setUp = setup();
    const { app, root, keyOn } = setUp;
    const path = await selectedShape(setUp);
    const fields = [
      ...root.querySelectorAll<HTMLInputElement>(".p2d-inspector input, .p2d-inspector textarea"),
    ].filter((f) => !["color", "checkbox", "radio", "range"].includes(f.type));
    expect(fields.length).toBeGreaterThan(0);
    for (const field of fields) {
      for (const name of ["+", "-", "0", "[", "]", "ArrowRight", "ArrowUp"]) {
        expect(keyOn(field, name).defaultPrevented).toBe(false);
      }
    }
    expect(app.drawing.view.zoom).toBe(1);
    expect(shapeOf(app.drawing, path)?.transform).toBeUndefined();
  });

  it('are heard on the page with shortcuts: "window"', () => {
    const { app, keyOn } = setup({ shortcuts: "window" });
    keyOn(document.body, "+");
    expect(app.drawing.view.zoom).toBe(1.25);
  });
});

describe("the keys that resize and move the selected shape", () => {
  it("leave the arrow keys of the list of shapes alone", async () => {
    const setUp = setup();
    const path = await selectedShape(setUp);
    const row = setUp.root.querySelector<HTMLElement>(".p2d-layers li") as HTMLElement;
    setUp.keyOn(row, "ArrowDown");
    expect(shapeOf(setUp.app.drawing, path)?.transform).toBeUndefined();
  });

  it("leave the arrow keys of a button alone", async () => {
    const setUp = setup();
    const path = await selectedShape(setUp);
    const radio = setUp.root.querySelector<HTMLInputElement>(
      ".p2d-toolbar input",
    ) as HTMLInputElement;
    setUp.keyOn(radio, "ArrowRight");
    expect(shapeOf(setUp.app.drawing, path)?.transform).toBeUndefined();
  });
});

describe("axe-core finds no violation in the zoom bar", () => {
  for (const theme of THEMES) {
    for (const lang of ["en", "ja"] as const) {
      for (const width of [1000, 390]) {
        it(`${theme}, ${lang}, ${width}px wide, zoomed in`, async () => {
          const { app, root } = setup({ theme, lang }, width, 700);
          expect(await axeViolations(root)).toEqual([]);
          app.drawing.changeCanvas({ zoom: 2 });
          expect(await axeViolations(root)).toEqual([]);
        });
      }
    }
  }
});
