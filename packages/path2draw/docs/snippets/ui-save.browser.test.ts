import { describe, expect, it, vi } from "vitest";
import {
  appCanvas,
  drawAcross,
  nextObjectUrl,
  PNG_EXPORT_TIMEOUT_MS,
  shapesIn,
} from "../../testing/docs-app.ts";
import { page } from "../../testing/docs-page.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import uiSaveHtml from "./ui-save.html?raw";

/** A drawing of 400 by 300 with one line, as toJSON gives it. */
const SAVED = JSON.stringify({
  schema: 1,
  width: 400,
  height: 300,
  shapes: {
    a: {
      type: "path",
      id: "a",
      z: "V",
      d: "M10 10L390 290",
      style: { strokeStyle: "#111", lineWidth: 4 },
    },
  },
});

describe("docs/ui.md", () => {
  it(
    "ui-save: starts from what GET /drawing gave, PUTs every change, and shows the exported PNG",
    async () => {
      const fetch = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(
          async (_url, init) => new Response(init?.method === "PUT" ? null : SAVED),
        );
      page(uiSaveHtml);
      const encoded = stubEncoder(); // the real encoder can wait 6.7 s for idle time
      await import("./ui-save.ts");
      expect(fetch).toHaveBeenCalledWith("/drawing");

      await drawAcross(appCanvas());
      const put = fetch.mock.calls.find(([, init]) => init?.method === "PUT");
      expect(put?.[0]).toBe("/drawing");
      expect(shapesIn(put?.[1]?.body as string)).toBe(2);

      const png = [...document.querySelectorAll<HTMLButtonElement>(".p2d-export button")].find(
        (b) => b.textContent === "Download as PNG",
      );
      expect(png?.disabled).toBe(false);
      const made = nextObjectUrl();
      png?.click();
      const url = await made;
      const preview = document.querySelector("#preview") as HTMLImageElement;
      expect(url).toMatch(/^blob:/);
      expect(encoded.map((e) => e.type)).toEqual(["image/png"]);
      expect(preview.src).toBe(url);
      expect(preview.alt).toBe("drawing.png");
    },
    PNG_EXPORT_TIMEOUT_MS,
  );
});
