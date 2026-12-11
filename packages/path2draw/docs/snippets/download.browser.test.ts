import { describe, expect, it, vi } from "vitest";
import { button, drag, page, QUICK_START_PAGE } from "../../testing/docs-page.ts";
import { stubEncoder } from "../../testing/encoder.ts";

describe("recipes", () => {
  it("download: PNG and SVG files, and a PNG for the clipboard", async () => {
    page(
      `${QUICK_START_PAGE}<button type="button" id="png">PNG</button><button type="button" id="svg">SVG</button><button type="button" id="copy">Copy</button>`,
    );
    const files: { name: string; blob: Blob }[] = [];
    const pending: Promise<void>[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      const name = this.download;
      pending.push(
        fetch(this.href)
          .then((response) => response.blob())
          .then((blob) => {
            files.push({ name, blob });
          }),
      );
    });
    const written: ClipboardItem[][] = [];
    vi.spyOn(navigator.clipboard, "write").mockImplementation(async (items) => {
      written.push(items);
    });

    await import("./download.ts");
    await drag([
      [100, 150],
      [300, 150],
    ]);

    const encoded = stubEncoder();
    button("png").click();
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    button("svg").click();
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    await Promise.all(pending);
    expect(files.map((f) => [f.name, f.blob.type])).toEqual([
      ["drawing.png", "image/png"],
      ["drawing.svg", "image/svg+xml"],
    ]);
    expect(await (files[1] as { blob: Blob }).blob.text()).toMatch(/^<svg\b[\s\S]*<path\b/);

    button("copy").click();
    await vi.waitFor(() => expect(written).toHaveLength(1));
    const [item] = written[0] as [ClipboardItem];
    expect(item.types).toEqual(["image/png"]);
    expect(await item.getType("image/png")).toBe(encoded[1]?.blob);
    expect(encoded.map((e) => [e.type, e.raster.width, e.raster.height])).toEqual([
      ["image/png", 800, 600],
      ["image/png", 800, 600],
    ]);
    expect(encoded[0]?.pixel(200, 150)[3]).toBeGreaterThan(0);
  });
});
