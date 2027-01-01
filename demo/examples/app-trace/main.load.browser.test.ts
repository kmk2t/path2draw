import type { DrawingData } from "path2draw";
import { describe, expect, it } from "vitest";
import { commands, userEvent } from "vitest/browser";
import { fire, frames } from "../../testing/app-main-mount.ts";
import { imageData, stripesTracer } from "../../testing/convert-mount.ts";
import {
  appWithAnImage,
  convertButtonIn,
  convertIn,
  expectOneGroupThatUndoTurnsIntoTheImage,
  isOpenIn,
  PANEL,
  panelIn,
  requestsOf,
  statusIn,
  TRACING,
  twoSquares,
} from "../../testing/convert-on-press.ts";
import { open } from "../../testing/open-in-dialog-helpers.ts";
import { until } from "../../testing/wait.ts";

// A file that has loaded stays loaded for the page, so the order of these tests matters: each one
// needs what the ones before it did not load.
describe("loading Convert to shapes", () => {
  it("does nothing with trace: false: no button, no request", async () => {
    const { root } = await appWithAnImage({ trace: false });
    expect(root.querySelector(".p2d-selection")?.checkVisibility()).toBe(true);
    expect(convertButtonIn(root)).toBeNull();
    expect([requestsOf(PANEL), requestsOf(TRACING)]).toEqual([0, 0]);
  });

  it("does not load the tracing for a function of your own", async () => {
    const { trace, calls } = stripesTracer();
    const { root } = await appWithAnImage({ trace });
    expect(requestsOf(PANEL)).toBe(0);
    convertButtonIn(root)?.click();
    await until(() => statusIn(root) === "Shapes: 6");
    expect(calls).toHaveLength(1);
    expect([requestsOf(PANEL), requestsOf(TRACING)]).toEqual([1, 0]);
  });

  it("says so when the files do not load, and the next press tries again", async () => {
    const { root, drawing, id, notice } = await appWithAnImage({
      clear: false,
      insertImage: false,
      export: false,
    });
    const button = convertButtonIn(root);
    expect(button?.checkVisibility()).toBe(true);
    await commands.blockTheTracing();
    try {
      button?.click();
      expect(button?.getAttribute("aria-busy")).toBe("true");
      await until(() => notice() !== undefined);
    } finally {
      await commands.letTheTracingThrough();
    }
    expect(notice()).toBe("Could not load Convert to shapes. Press it again.");
    expect(button?.hasAttribute("aria-busy")).toBe(false);
    expect(isOpenIn(root)).toBe(false);
    expect(drawing.selection.ids).toEqual([id]);

    button?.click();
    await until(() => isOpenIn(root));
    await convertIn(root);
    expectOneGroupThatUndoTurnsIntoTheImage(drawing, id);
  });
});

describe("the first press of Convert to shapes", () => {
  it("opens the panel with trace: true, once also for two presses", async () => {
    const { root, drawing, id } = await appWithAnImage({ trace: true });
    const button = convertButtonIn(root);
    expect(button?.checkVisibility()).toBe(true);
    button?.click();
    button?.click();
    expect(isOpenIn(root)).toBe(false);
    await until(() => isOpenIn(root));
    expect(root.querySelectorAll(".p2d-convert")).toHaveLength(1);
    expect(button?.hasAttribute("aria-busy")).toBe(false);
    await convertIn(root);
    expectOneGroupThatUndoTurnsIntoTheImage(drawing, id);
  });

  it.each([
    ["nothing", []],
    ["another image", ["other"]],
    ["another image as well", ["first", "other"]],
  ])("opens nothing when %s was selected while it loaded", async (_, ids) => {
    const { root, drawing } = await appWithAnImage();
    drawing.update([imageData("first"), imageData("other")]);
    drawing.select(["first"]);
    convertButtonIn(root)?.click();
    drawing.select(ids);
    await until(() => panelIn(root) !== null);
    await frames();
    expect(isOpenIn(root)).toBe(false);
    expect(drawing.selection.ids).toEqual(ids);
    expect(drawing.tool).not.toBeNull();
  });

  it("opens for the image of the last press", async () => {
    const { root, drawing } = await appWithAnImage();
    drawing.update([imageData("other")]);
    convertButtonIn(root)?.click();
    drawing.select(["other"]);
    convertButtonIn(root)?.click();
    await until(() => isOpenIn(root));
    expect(drawing.selection.ids).toEqual(["other"]);
  });

  it("opens nothing under the list of shapes that was opened on a phone while it loaded", async () => {
    const { root, toggle, side } = await appWithAnImage({}, 390);
    convertButtonIn(root)?.click();
    toggle().click();
    await until(() => panelIn(root) !== null);
    await frames();
    expect(isOpenIn(root)).toBe(false);
    expect(side().checkVisibility()).toBe(true);
    expect(side().hasAttribute("inert")).toBe(false);
  });

  it("does not open in the middle of a drag, which goes on", async () => {
    const { root, canvas, drawing, id } = await appWithAnImage({ width: 800, height: 600 });
    const before = JSON.stringify(drawing.shapes);
    convertButtonIn(root)?.click();
    fire(canvas, "pointerdown", [0.5, 0.5]);
    fire(canvas, "pointermove", [0.6, 0.6]);
    expect(drawing.active).toBe(true);
    await until(() => panelIn(root) !== null);
    await frames();
    expect(isOpenIn(root)).toBe(false);
    fire(canvas, "pointerup", [0.6, 0.6]);
    expect(drawing.selection.ids).toEqual([id]);
    expect(JSON.stringify(drawing.shapes)).not.toBe(before);
  });

  it("does not take the focus from a field of the page that got it while it loaded", async () => {
    const { root, container } = await appWithAnImage();
    const field = document.createElement("input");
    container.append(field);
    convertButtonIn(root)?.click();
    field.focus();
    await until(() => panelIn(root) !== null);
    await frames();
    expect(isOpenIn(root)).toBe(false);
    expect(document.activeElement).toBe(field);
    convertButtonIn(root)?.focus();
    convertButtonIn(root)?.click();
    expect(isOpenIn(root)).toBe(true);
  });

  it("leaves nothing behind when the app is destroyed while it loads", async () => {
    const { app, root, container } = await appWithAnImage();
    convertButtonIn(root)?.click();
    app.destroy();
    await frames();
    expect(container.childElementCount).toBe(0);
    expect(panelIn(root)).toBeNull();
  });

  it("works in the dialog too", async () => {
    const image = { src: twoSquares().toDataURL("image/png"), width: 200, height: 120 };
    const { id, ...picture } = imageData("picture", {
      d: "M0 0H200V120H0Z",
      image,
      transform: [4, 0, 0, 4, 0, 60],
    });
    const { dialog, canvas, done, result } = await open({
      tool: "select",
      data: {
        schema: 2,
        width: 800,
        height: 600,
        shapes: { [id]: { type: "path", id, ...picture } },
      } as DrawingData,
    });
    await userEvent.click(canvas);
    convertButtonIn(dialog)?.click();
    await until(() => isOpenIn(dialog));
    await convertIn(dialog);
    done.click();
    const svg = (await result)?.svg ?? "";
    expect(svg.match(/<path/g)).toHaveLength(2);
    expect(svg).not.toContain("<image");
  });
});
// 時間を測るための一時的な行
