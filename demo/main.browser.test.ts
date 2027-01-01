import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import html from "./index.html?raw";
import { press } from "./testing/app-layers-mount.ts";
import { $, frames, openPage } from "./testing/page.ts";
import { fileOf, paintedCanvas } from "./testing/pictures.ts";
import { openLayers } from "./testing/ui.ts";
import { until } from "./testing/wait.ts";

const inTheApp = (name: string) => $<HTMLButtonElement>(`.p2d-app button[aria-label="${name}"]`);

const drawingOnPaper = () =>
  paintedCanvas(200, 120, (ctx) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 200, 120);
    ctx.fillStyle = "#e03131";
    ctx.fillRect(20, 20, 60, 60);
    ctx.fillStyle = "#1c7ed6";
    ctx.fillRect(120, 40, 60, 60);
  });

describe("the top page", () => {
  it("converts an inserted image to shapes", async () => {
    openPage(html);
    await import("./main.ts");
    const input = $<HTMLInputElement>('.p2d-app input[type="file"]');
    const picked = new DataTransfer();
    picked.items.add(await fileOf(drawingOnPaper(), "image/png", "drawing.png"));
    input.files = picked.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));

    await until(() => inTheApp("Convert to shapes")?.checkVisibility() === true);
    inTheApp("Convert to shapes").click();
    await until(() => document.querySelector(".p2d-convert") !== null);
    const convert = [...document.querySelectorAll<HTMLButtonElement>(".p2d-convert button")].at(-1);
    await until(() => convert?.getAttribute("aria-disabled") !== "true");
    expect($(".p2d-convert [role=status]").textContent).toMatch(/^Shapes: [1-9]\d*$/);
    convert?.click();
    expect(inTheApp("Duplicate").checkVisibility()).toBe(true);
  });
});

describe("the top page on a computer and on a phone", () => {
  it.each([
    ["computer", 1280, 800],
    ["phone", 390, 844],
  ])("can play the first drawing as soon as it opens: %s", async (name, width, height) => {
    localStorage.clear();
    await page.viewport(width, height);
    openPage(html);
    const main = `./main.ts?first-${name}`;
    await import(/* @vite-ignore */ main);
    const root = $(".p2d-app");
    const canvas = $<HTMLCanvasElement>(".p2d-app-canvas", root);
    const play = $<HTMLButtonElement>(".p2d-play button", root);
    await until(() => !play.disabled);
    expect(root.dataset.p2dMotion).toBeUndefined();
    const atRest = canvas.toDataURL();
    await userEvent.click(play);
    await until(() => canvas.toDataURL() !== atRest);
    await userEvent.click(play);
    localStorage.clear();
  });

  it.each([
    ["computer", 1280, 800],
    ["phone", 390, 844],
  ])(
    "gives a shape a motion, stops the drawing and plays it again: %s",
    async (name, width, height) => {
      await page.viewport(width, height);
      openPage(html);
      // A query of its own: each size gets a page that has started afresh
      const main = `./main.ts?${name}`;
      await import(/* @vite-ignore */ main);
      const root = $(".p2d-app");
      openLayers(root);
      $<HTMLButtonElement>(".p2d-layer-name", root).click();
      const motion = $<HTMLDetailsElement>('details[data-section="motion"]', root);
      motion.open = true;
      const kind = $<HTMLSelectElement>("select", motion);
      kind.value = "blink";
      kind.dispatchEvent(new Event("change", { bubbles: true }));
      $<HTMLInputElement>('input[value="loop"]', motion).click();
      $<HTMLButtonElement>(".p2d-layers-close", root).click();

      const canvas = $<HTMLCanvasElement>(".p2d-app-canvas", root);
      const play = $<HTMLButtonElement>(".p2d-play button", root);
      expect(play.getAttribute("aria-label")).toBe("Stop");
      await userEvent.click(play);
      expect(play.getAttribute("aria-label")).toBe("Play");
      press(root, "Escape");
      await frames();
      const atRest = canvas.toDataURL();
      await frames();
      expect(canvas.toDataURL()).toBe(atRest);
      await userEvent.click(play);
      await until(() => canvas.toDataURL() !== atRest);
      expect(play.getAttribute("aria-label")).toBe("Stop");
    },
  );
});

describe("the header of the top page", () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme;
    localStorage.removeItem("path2draw-demo-theme");
  });

  const themeButton = () => $<HTMLButtonElement>("header .theme");
  const pageColor = () => getComputedStyle(document.body).backgroundColor;
  const appColor = () => getComputedStyle($(".p2d-app")).backgroundColor;

  it("goes from the colors of the device to light, to dark and back, the page and the app together", async () => {
    openPage(html);
    const main = "./main.ts?theme";
    await import(/* @vite-ignore */ main);
    expect(themeButton().checkVisibility()).toBe(true);
    expect(themeButton().getAttribute("aria-label")).toBe("Colors: System");
    expect($(".p2d-app").dataset.p2dTheme).toBeUndefined();

    themeButton().click();
    expect(themeButton().getAttribute("aria-label")).toBe("Colors: Light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect($(".p2d-app").dataset.p2dTheme).toBe("light");
    const lightPage = pageColor();
    const lightApp = appColor();

    themeButton().click();
    expect(themeButton().getAttribute("aria-label")).toBe("Colors: Dark");
    expect($(".p2d-app").dataset.p2dTheme).toBe("dark");
    expect(pageColor()).not.toBe(lightPage);
    expect(appColor()).not.toBe(lightApp);
    expect(localStorage.getItem("path2draw-demo-theme")).toBe("dark");

    themeButton().click();
    expect(themeButton().getAttribute("aria-label")).toBe("Colors: System");
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(localStorage.getItem("path2draw-demo-theme")).toBeNull();
  });

  it("opens in the colors that were chosen on the visit before", async () => {
    localStorage.setItem("path2draw-demo-theme", "dark");
    openPage(html);
    const main = "./main.ts?theme-kept";
    await import(/* @vite-ignore */ main);
    expect(themeButton().getAttribute("aria-label")).toBe("Colors: Dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect($(".p2d-app").dataset.p2dTheme).toBe("dark");
  });
});

describe("the first drawing of the top page", () => {
  it("has the name as one group and the line under it in the list of layers", async () => {
    localStorage.clear();
    await page.viewport(1280, 800);
    openPage(html);
    const main = "./main.ts?first-drawing";
    await import(/* @vite-ignore */ main);
    const root = $(".p2d-app");
    openLayers(root);
    await until(() => root.querySelectorAll(".p2d-layer-row").length === 2);
    localStorage.clear();
  });
});
