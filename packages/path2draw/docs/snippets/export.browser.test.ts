import { describe, expect, it, vi } from "vitest";
import { page, QUICK_START_PAGE } from "../../testing/docs-page.ts";
import { stubEncoder } from "../../testing/encoder.ts";

describe("README examples", () => {
  it("export: SVG text, a PNG blob and a JPEG blob", async () => {
    page(`${QUICK_START_PAGE}<pre id="svg"></pre><a id="download">PNG</a>`);
    const encoded = stubEncoder();
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    await import("./export.ts");
    expect(document.querySelector("#svg")?.textContent).toMatch(/^<svg\b/);
    expect(encoded.map((e) => [e.type, e.quality, e.raster.width, e.raster.height])).toEqual([
      ["image/png", undefined, 800, 600],
      ["image/jpeg", 0.9, 1600, 1200],
    ]);
    const link = document.querySelector("#download") as HTMLAnchorElement;
    expect(createObjectURL).toHaveBeenCalledWith(encoded[0]?.blob);
    expect(link.href).toBe(createObjectURL.mock.results[0]?.value);
    expect(link.dataset.jpegSize).toBe(String(encoded[1]?.blob.size));
  });
});
