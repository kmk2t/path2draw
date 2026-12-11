import { describe, expect, it } from "vitest";
import { APP } from "../../testing/docs-app.ts";
import { page } from "../../testing/docs-page.ts";

describe("docs/ui.md", () => {
  it("ui-own-tool:the marker is in the toolbar between the pen and the eraser", async () => {
    page(APP);
    await import("./ui-own-tool.ts");
    const tools = [...document.querySelectorAll<HTMLInputElement>("#app .p2d-toolbar input")];
    expect(tools.map((input) => input.value)).toEqual(["pen", "marker", "eraser"]);
  });
});
