import { describe, expect, it } from "vitest";
import {
  drawAcross,
  nextObjectUrl,
  openDialog,
  PNG_EXPORT_TIMEOUT_MS,
  pressInDialog,
} from "../../testing/docs-app.ts";
import { page } from "../../testing/docs-page.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import uiDialogHtml from "./ui-dialog.html?raw";

describe("docs/ui.md", () => {
  it(
    "ui-dialog: Done shows the PNG, the next open goes on from it, and Cancel changes nothing",
    async () => {
      page(uiDialogHtml);
      const encoded = stubEncoder(); // the real encoder can wait 6.7 s for idle time
      await import("./ui-dialog.ts");
      const preview = document.querySelector("#preview") as HTMLImageElement;

      const canvas = await openDialog("#draw");
      expect(document.querySelector(".p2d-layer-row")).toBeNull();
      await drawAcross(canvas);
      expect(document.querySelectorAll(".p2d-layer-row")).toHaveLength(1);
      const made = nextObjectUrl();
      pressInDialog("done");
      const shown = await made;
      expect(shown).toMatch(/^blob:/);
      expect(encoded.map((e) => e.type)).toEqual(["image/png"]);
      expect(preview.src).toBe(shown);
      expect(document.querySelector("dialog")).toBeNull();

      await openDialog("#draw");
      expect(document.querySelectorAll(".p2d-layer-row")).toHaveLength(1);
      pressInDialog("cancel");
      expect(document.querySelector("dialog")).toBeNull();
      expect(preview.src).toBe(shown);
    },
    PNG_EXPORT_TIMEOUT_MS,
  );
});
