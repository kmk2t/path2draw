import { describe, expect, it, vi } from "vitest";
import { button, frames, openPage } from "../../testing/page.ts";
import { eventually } from "../../testing/wait.ts";
import html from "./index.html?raw";

describe("the page infinite-canvas", () => {
  it("zooms out to 10%, back to 100% with the start at the top left, and downloads what is drawn", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await frames();
    expect(button("reset").textContent).toBe("100%");
    expect(button("png").disabled).toBe(true);
    for (let i = 0; i < 12; i++) button("zoom-out").click();
    expect(button("reset").textContent).toBe("10%");
    expect(button("zoom-out").disabled).toBe(true);
    button("reset").click();
    expect(button("reset").textContent).toBe("100%");

    const box = canvas.getBoundingClientRect();
    const at = (x: number, y: number) => ({ clientX: box.left + x, clientY: box.top + y });
    const fire = (type: string, x: number, y: number) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          ...at(x, y),
        }),
      );
    fire("pointerdown", 40, 40);
    fire("pointermove", 140, 40);
    fire("pointerup", 240, 40);
    await frames();
    expect(button("undo").disabled).toBe(false);
    expect(button("png").disabled).toBe(false);

    const saved: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      saved.push(blob as Blob);
      return "blob:drawing";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    button("png").click();
    await eventually(() => expect(saved).toHaveLength(1));
    const image = await createImageBitmap(saved[0] as Blob);
    // the line from x 40 to 240 with the pen of 4, a margin of 16, at scale 2
    expect([image.width, image.height]).toEqual([(200 + 4 + 32) * 2, (4 + 32) * 2]);
  });
});
// 時間を測るための一時的な行
