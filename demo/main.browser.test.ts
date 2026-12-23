import { describe, expect, it } from "vitest";
import html from "./index.html?raw";
import { $, openPage } from "./testing/page.ts";
import { fileOf, paintedCanvas } from "./testing/pictures.ts";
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
