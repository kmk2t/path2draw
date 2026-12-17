import { describe, expect, it } from "vitest";
import { $, drag, frames, isDark, isWhite, openPage, uncaptured } from "../../testing/page.ts";
import html from "./index.html?raw";

describe("the page room", () => {
  it("shows a line drawn on one copy on the other, and each undo takes back only its own", async () => {
    openPage(html);
    await import("./main.ts");
    const ann = uncaptured($<HTMLCanvasElement>("#ann-board"));
    const bo = uncaptured($<HTMLCanvasElement>("#bo-board"));
    const button = (id: string) => $<HTMLButtonElement>(`#${id}`);
    expect(button("ann-undo").disabled).toBe(true);

    await drag(ann, [
      [100, 150],
      [300, 150],
    ]);
    expect(isDark(ann, 200, 150)).toBe(true);
    expect(isDark(bo, 200, 150)).toBe(true);
    expect($("#status").textContent).toBe("Ann sent 1 shape.");
    expect(button("ann-undo").disabled).toBe(false);
    expect(button("bo-undo").disabled).toBe(true);

    await drag(bo, [
      [100, 400],
      [300, 400],
    ]);
    expect(isDark(ann, 200, 400)).toBe(true);
    expect($("#status").textContent).toBe("Bo sent 1 shape.");

    button("ann-undo").click();
    await frames();
    expect(isWhite(ann, 200, 150)).toBe(true);
    expect(isWhite(bo, 200, 150)).toBe(true);
    expect(isDark(ann, 200, 400)).toBe(true);
    expect(isDark(bo, 200, 400)).toBe(true);

    button("bo-move").click();
    expect(button("bo-move").getAttribute("aria-pressed")).toBe("true");
    expect(button("bo-pen").getAttribute("aria-pressed")).toBe("false");
    await drag(bo, [
      [200, 400],
      [200, 500],
    ]);
    expect(isWhite(ann, 200, 400)).toBe(true);
    expect(isDark(ann, 200, 500)).toBe(true);
  });

  it("names each button with the copy it is in", async () => {
    openPage(html);
    await import("./main.ts?second-visit");
    const name = (id: string) =>
      ($(`#${id}`).getAttribute("aria-labelledby") ?? "")
        .split(" ")
        .map((part) => $(`#${part}`).textContent)
        .join(" ");
    expect(name("ann-undo")).toBe("Undo Ann");
    expect(name("bo-undo")).toBe("Undo Bo");
  });
});
