import { describe, expect, it } from "vitest";
import { appCanvas } from "../../testing/docs-app.ts";
import { page } from "../../testing/docs-page.ts";
import uiQuickStartHtml from "./ui-quick-start.html?raw";

describe("docs/ui.md", () => {
  it("ui-quick-start: the app fills the height of #app", async () => {
    page(uiQuickStartHtml);
    await import("./ui-quick-start.ts");
    const canvas = appCanvas();
    expect(canvas.getBoundingClientRect().height).toBeGreaterThan(100);
    expect(canvas.getAttribute("aria-label")).toBe("Drawing");
  });
});
