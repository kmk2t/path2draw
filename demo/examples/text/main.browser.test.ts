import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { $, button, drag, frames, isDark, isWhite, openPage } from "../../testing/page.ts";
import { axeViolations } from "../../testing/ui.ts";
import html from "./index.html?raw";

const field = () => document.querySelector("textarea");
// Along the middle of the word: one point can fall in a hole of a letter, whose shape is the font's
const alongTheWord = Array.from({ length: 21 }, (_, i): [number, number] => [100 + i * 8, 520]);

describe("the page text", () => {
  it("Text is the first tool and adds a text in the size picked; with Edit, a double click opens the label's words", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    await frames();
    expect(button("tool-text").getAttribute("aria-pressed")).toBe("true");
    expect(alongTheWord.every(([x, y]) => isWhite(canvas, x, y))).toBe(true);

    const size = $<HTMLSelectElement>("#size");
    size.value = "56";
    size.dispatchEvent(new Event("change"));
    await drag(canvas, [[100, 520]]);
    expect(field()).not.toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
    await userEvent.keyboard("Garden{Escape}");
    await frames();
    expect(field()).toBeNull();
    expect(alongTheWord.some(([x, y]) => isDark(canvas, x, y))).toBe(true);
    expect(button("undo").disabled).toBe(false);

    button("tool-edit").click();
    await drag(canvas, [[460, 220]]);
    await drag(canvas, [[460, 220]]);
    expect(field()?.value).toBe("Our house");
    await userEvent.keyboard("{Escape}");
    expect(field()).toBeNull();
  });
});
// 時間を測るための一時的な行
