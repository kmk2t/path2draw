import { describe, expect, it, vi } from "vitest";
import { APP, appCanvas, drawAcross, shapesIn } from "../../testing/docs-app.ts";
import { page } from "../../testing/docs-page.ts";

describe("docs/ui.md", () => {
  it("ui-options: Japanese words, onChange after a line, and the line kept under storageKey", async () => {
    page(APP);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await import("./ui-options.ts");
    const canvas = appCanvas();
    expect(canvas.getAttribute("aria-label")).toBe("絵");
    expect(log).not.toHaveBeenCalled();

    await drawAcross(canvas);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]?.[0]).toBeGreaterThan(0);
    await vi.waitFor(() => expect(shapesIn(localStorage.getItem("my-drawing"))).toBe(1));
  });
});
