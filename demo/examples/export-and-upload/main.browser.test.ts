import { describe, expect, it, vi } from "vitest";
import { drawAcross, exportAs } from "../../testing/app-pages.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import { appCanvas, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page export-and-upload", () => {
  it("gives the file to the page instead of downloading it, and the buttons wait for the upload", async () => {
    const downloaded = vi.spyOn(HTMLAnchorElement.prototype, "click");
    vi.useFakeTimers({ toFake: ["setTimeout"] }); // the page waits 500 ms for its fake upload
    try {
      openPage(html);
      const encoded = stubEncoder();
      await import("./main.ts");
      const status = document.querySelector("#status") as HTMLElement;
      const trigger = document.querySelector<HTMLButtonElement>(".p2d-export > button");
      expect(status.textContent).toBe("Draw, then open Download and choose SVG or PNG.");
      expect(trigger?.disabled).toBe(true);

      await drawAcross(appCanvas());
      expect(trigger?.disabled).toBe(false);
      await exportAs(document, "svg");
      expect(status.textContent).toBe("Uploading drawing.svg…");
      expect(trigger?.disabled).toBe(true);
      await vi.advanceTimersByTimeAsync(500);
      expect(status.textContent).toMatch(/^Uploaded drawing\.svg \(svg, [1-9]\d* bytes\)\.$/);
      expect(trigger?.disabled).toBe(false);

      await exportAs(document, "png");
      expect(status.textContent).toBe("Uploading drawing.png…");
      await vi.advanceTimersByTimeAsync(500);
      expect(status.textContent).toBe("Uploaded drawing.png (png, 0 bytes).");
      expect(encoded.map((e) => e.type)).toEqual(["image/png"]);

      const files = [...document.querySelectorAll<HTMLImageElement>("#files img")];
      expect(files.map((img) => img.alt)).toEqual(["drawing.png", "drawing.svg"]);
      expect(files.every((img) => img.src.startsWith("blob:"))).toBe(true);
      expect(downloaded).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
