import { describe, expect, it } from "vitest";
import { drawAcross, pressInDialog } from "../../testing/app-pages.ts";
import { stubEncoder } from "../../testing/encoder.ts";
import { $, nextObjectUrl, openDialog, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

const rows = () => document.querySelectorAll(".p2d-layer-row").length;

describe("the page open-in-dialog", () => {
  it("Done shows the PNG, the next open goes on from it, and Cancel changes nothing", async () => {
    openPage(html);
    const encoded = stubEncoder();
    await import("./main.ts");
    const preview = $<HTMLImageElement>("#preview");
    expect(preview.hidden).toBe(true);
    expect($("#empty").hidden).toBe(false);

    const canvas = await openDialog("#full");
    expect(document.querySelector("dialog")?.dataset.size).not.toBe("small");
    expect(rows()).toBe(0);
    await drawAcross(canvas);
    expect(rows()).toBe(1);
    const made = nextObjectUrl();
    pressInDialog("done");
    const shown = await made;
    expect(shown).toMatch(/^blob:/);
    expect(encoded.map((e) => e.type)).toEqual(["image/png"]);
    expect(preview.src).toBe(shown);
    expect(preview.hidden).toBe(false);
    expect($("#empty").hidden).toBe(true);
    expect(document.querySelector("dialog")).toBeNull();

    // the small one goes on from the drawing of the full one
    await openDialog("#small");
    expect(document.querySelector("dialog")?.dataset.size).toBe("small");
    expect(rows()).toBe(1);
    pressInDialog("cancel");
    expect(document.querySelector("dialog")).toBeNull();
    expect(preview.src).toBe(shown);
  });
});
