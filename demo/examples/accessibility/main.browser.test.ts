import { describe, expect, it } from "vitest";
import { $, button, fire, frames, openPage } from "../../testing/page.ts";
import { axeViolations } from "../../testing/ui.ts";
import html from "./index.html?raw";

describe("the page accessibility", () => {
  it("names the canvas, and says what the drawing holds, but not while a stroke is being drawn", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    const status = $("#status");
    await import("./main.ts");
    await frames();
    expect(canvas.getAttribute("role")).toBe("img");
    expect(canvas.getAttribute("aria-label")).toMatch(/\w+/);
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe("The drawing is empty.");

    fire(canvas, "pointerdown", 100, 150);
    fire(canvas, "pointermove", 200, 150);
    expect(status.textContent).toBe("The drawing is empty."); // unchanged in the middle of the stroke
    fire(canvas, "pointermove", 300, 150);
    fire(canvas, "pointerup", 300, 150);
    await frames();
    expect(status.textContent).toBe("Shapes in the drawing: 1.");

    button("clear").click();
    expect(status.textContent).toBe("The drawing is empty.");
    button("undo").click();
    expect(status.textContent).toBe("Shapes in the drawing: 1.");
  });

  it("uses real buttons that the keyboard reaches, and has no axe violations", async () => {
    openPage(html);
    await import("./main.ts?second-visit");
    await frames();
    for (const id of ["undo", "redo", "clear"]) {
      expect(button(id).tagName).toBe("BUTTON");
      expect(button(id).type).toBe("button");
    }
    const enabled = button("undo");
    enabled.disabled = false;
    enabled.focus();
    expect(document.activeElement).toBe(enabled);
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
