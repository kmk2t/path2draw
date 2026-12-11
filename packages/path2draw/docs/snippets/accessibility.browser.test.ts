import { describe, expect, it } from "vitest";
import { board, fire, frames, page } from "../../testing/docs-page.ts";
import accessibilityHtml from "./accessibility.html?raw";

describe("recipes", () => {
  it("accessibility: the canvas has a name, and the status says what the drawing holds, but not while a stroke is being drawn", async () => {
    page(accessibilityHtml);
    const status = document.querySelector("#status") as HTMLElement;
    await import("./accessibility.ts");
    await frames();
    expect(board().getAttribute("role")).toBe("img");
    expect(board().getAttribute("aria-label")).toMatch(/\w+/);
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe("The drawing is empty.");

    fire("pointerdown", 100, 150);
    fire("pointermove", 200, 150);
    const statusInTheMiddleOfTheStroke = status.textContent;
    expect(statusInTheMiddleOfTheStroke).toBe("The drawing is empty.");
    fire("pointermove", 300, 150);
    fire("pointerup", 300, 150);
    await frames();
    expect(status.textContent).toBe("Shapes in the drawing: 1.");
  });
});
