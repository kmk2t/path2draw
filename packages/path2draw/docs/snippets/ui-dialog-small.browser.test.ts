import { describe, expect, it, vi } from "vitest";
import {
  drawAcross,
  openDialog,
  PNG_EXPORT_TIMEOUT_MS,
  pressInDialog,
} from "../../testing/docs-app.ts";
import { page } from "../../testing/docs-page.ts";
import { stubEncoder } from "../../testing/encoder.ts";

describe("docs/ui.md", () => {
  it(
    "ui-dialog-small: Done sends the PNG, and a blank drawing is not sent",
    async () => {
      page('<button type="button" id="sign">Sign</button>');
      stubEncoder(); // the real encoder can wait 6.7 s for idle time
      const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response());
      await import("./ui-dialog-small.ts");

      const canvas = await openDialog("#sign");
      expect(document.querySelector("dialog")?.dataset.size).toBe("small");
      await drawAcross(canvas);
      pressInDialog("done");
      await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1), {
        timeout: PNG_EXPORT_TIMEOUT_MS,
      });
      const [url, init] = fetch.mock.calls[0] ?? [];
      expect(url).toBe("/sign");
      expect(init?.method).toBe("POST");
      expect((init?.body as Blob | undefined)?.type).toBe("image/png");

      await openDialog("#sign");
      pressInDialog("done");
      await vi.waitFor(() => expect(document.querySelector("dialog")).toBeNull(), {
        timeout: PNG_EXPORT_TIMEOUT_MS,
      });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
    PNG_EXPORT_TIMEOUT_MS,
  );
});
