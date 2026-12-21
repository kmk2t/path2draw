import { describe, expect, it } from "vitest";
import { $, button, frames, isWhite, openPage } from "../../testing/page.ts";
import { fileOf, solid, until } from "../../testing/pictures.ts";
import { axeViolations } from "../../testing/ui.ts";
import html from "./index.html?raw";

const green = (canvas: HTMLCanvasElement) => {
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const { data } = ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1);
  return (data[1] as number) > 150 && (data[0] as number) < 120 && (data[2] as number) < 120;
};

describe("the page images", () => {
  it("starts with a picture placed and selected, and Insert image adds the file chosen as one undo step", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await until(() => !button("undo").disabled);
    await frames();
    expect(isWhite(canvas, 400, 300)).toBe(false);
    expect(button("tool-move").getAttribute("aria-pressed")).toBe("true");
    expect(await axeViolations(document.body)).toEqual([]);

    const input = $<HTMLInputElement>("#file");
    expect(input.accept).toBe("image/*");
    const transfer = new DataTransfer();
    transfer.items.add(await fileOf(solid("#2f9e44", 100, 100), "image/png", "green.png"));
    input.files = transfer.files;
    input.dispatchEvent(new Event("change"));
    await until(() => green(canvas));
    expect(green(canvas)).toBe(true);
    expect(input.value).toBe("");
    expect($("#status").textContent).toBe("");

    button("undo").click();
    await frames();
    expect(green(canvas)).toBe(false);
    button("redo").click();
    await until(() => green(canvas));
    expect(green(canvas)).toBe(true);
  });

  it("says why when the file is not a picture, and puts nothing in", async () => {
    openPage(html);
    await import("./main.ts?second-visit");
    await until(() => !button("undo").disabled);
    const input = $<HTMLInputElement>("#file");
    const transfer = new DataTransfer();
    transfer.items.add(new File(["not a picture"], "notes.png", { type: "image/png" }));
    input.files = transfer.files;
    input.dispatchEvent(new Event("change"));
    await until(() => ($("#status").textContent ?? "") !== "");
    expect($("#status").textContent).toMatch(/could not be placed/);
  });
});
