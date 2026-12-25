import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { commands } from "vitest/browser";
import { drawLine, frames, setup } from "../../testing/app-main-mount.ts";
import { twoSquares } from "../../testing/convert-on-press.ts";
import { open } from "../../testing/open-in-dialog-helpers.ts";
import { until } from "../../testing/wait.ts";

const PAPER = { width: 800, height: 600 };

const mountOnPaper = (options: Parameters<typeof setup>[0] = {}) => {
  const mounted = setup({ ...PAPER, ...options });
  return { ...mounted, notice: () => mounted.part(".p2d-notice-box")?.textContent };
};

// What has loaded stays loaded for the page, so the order of these tests matters: the last one lets
// the rest of the app through.
describe("an app whose rest does not load", () => {
  beforeAll(() => commands.blockTheRestOfTheApp());
  afterAll(() => commands.letTheRestOfTheAppThrough());

  it("draws, undoes, redoes and clears", async () => {
    const { app, canvas, button } = mountOnPaper();
    drawLine(canvas);
    expect(app.drawing.shapes).toHaveLength(1);
    button("Undo")?.click();
    expect(app.drawing.shapes).toHaveLength(0);
    button("Redo")?.click();
    expect(app.drawing.shapes).toHaveLength(1);
    button("New page")?.click();
    await until(() => app.drawing.shapes.length === 0);
  });

  it.each([
    ["the list of shapes", ".p2d-app-toggle"],
    ["the colors", ".p2d-paint-button"],
    ["the zoom", ".p2d-zoom-level"],
    ["the menu of a tool", ".p2d-tool-more"],
    ["the export", ".p2d-export button"],
  ])("says so when %s is pressed, and the pen still draws", async (_, selector) => {
    const { app, canvas, part, notice, side } = mountOnPaper();
    drawLine(canvas);
    const pressed = part(selector) as HTMLButtonElement;
    pressed.click();
    expect(pressed.getAttribute("aria-busy")).toBe("true");
    await until(() => notice() !== undefined);
    expect(notice()).toBe("Could not load this part. Try again.");
    expect(pressed.hasAttribute("aria-busy")).toBe(false);
    expect(side().hidden).toBe(true);
    drawLine(canvas);
    expect(app.drawing.shapes).toHaveLength(2);
  });

  it("says so for a press of a tool that is not there, and drops the press", async () => {
    const { app, canvas, notice } = mountOnPaper();
    app.tool = "rect";
    drawLine(canvas);
    await until(() => notice() !== undefined);
    expect(app.drawing.shapes).toHaveLength(0);
    app.tool = "pen";
    drawLine(canvas);
    expect(app.drawing.shapes).toHaveLength(1);
  });

  it("says so in Japanese for a picture that was put in", async () => {
    const { app, part, notice } = mountOnPaper({ lang: "ja" });
    const blob = await new Promise<Blob | null>((resolve) => twoSquares().toBlob(resolve));
    const files = new DataTransfer();
    files.items.add(new File([blob as Blob], "squares.png", { type: "image/png" }));
    const input = part('input[type="file"]') as HTMLInputElement;
    input.files = files.files;
    input.dispatchEvent(new Event("change"));
    await until(() => notice() !== undefined);
    expect(notice()).toBe("この部分を読み込めませんでした。もう一度試してください");
    expect(app.drawing.shapes).toHaveLength(0);
  });

  it("gives the result of the dialog", async () => {
    const { canvas, done, result } = await open(PAPER);
    drawLine(canvas);
    done.click();
    const got = await result;
    expect(got?.empty).toBe(false);
    expect(got?.svg).toContain("<path");
    expect(got?.png.type).toBe("image/png");
  });

  it("tries again at the next press, and has every part when that loads", async () => {
    const { app, canvas, toggle, side, notice, part } = mountOnPaper();
    toggle().click();
    await until(() => notice() !== undefined);
    await commands.letTheRestOfTheAppThrough();
    toggle().click();
    await until(() => !side().hidden);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    app.tool = "rect";
    drawLine(canvas);
    expect(app.drawing.shapes).toHaveLength(1);
    part(".p2d-paint-button")?.click();
    await frames();
    expect(part(".p2d-palette")?.checkVisibility()).toBe(true);
  });
});
