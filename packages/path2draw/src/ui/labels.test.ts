import { describe, expect, it } from "vitest";
import { en, ja, type Labels } from "./labels.ts";

describe("labels", () => {
  it("name the default colors and widths, in both languages", () => {
    expect([en.black, en.red, en.orange, en.green, en.blue]).toEqual([
      "Black",
      "Red",
      "Orange",
      "Green",
      "Blue",
    ]);
    expect([en.thin, en.medium, en.thick, en.colors, en.widths, en.customColor]).toEqual([
      "Thin",
      "Medium",
      "Thick",
      "Color",
      "Width",
      "Custom color",
    ]);
    expect([en.customLineWidth, ja.customLineWidth]).toEqual(["Custom width", "太さを選ぶ"]);
    expect([ja.colors, ja.widths]).toEqual(["色", "太さ"]);
  });

  it("name each tool of the toolbar, in both languages", () => {
    const tools = [
      "pen",
      "line",
      "text",
      "rect",
      "roundRect",
      "ellipse",
      "eraser",
      "partEraser",
      "move",
      "edit",
    ] as const satisfies readonly (keyof Labels)[];
    expect(tools.map((key) => en[key])).toEqual([
      "Pen",
      "Line",
      "Text",
      "Rect",
      "Rounded",
      "Ellipse",
      "Eraser",
      "Trim",
      "Move",
      "Edit",
    ]);
    for (const key of tools) expect(ja[key]).toBeTruthy();
  });

  it("name the size and the fonts of a text, in both languages", () => {
    const keys = ["textSize", "font", "fontSansSerif", "fontSerif", "fontMonospace"] as const;
    expect(keys.map((key) => en[key])).toEqual([
      "Size",
      "Font",
      "Sans-serif",
      "Serif",
      "Monospace",
    ]);
    expect(keys.map((key) => ja[key])).toEqual(["サイズ", "書体", "ゴシック体", "明朝体", "等幅"]);
  });

  it("name the button that inserts a picture, its failure and a picture in the list, in both languages", () => {
    const keys = ["insertImage", "imageFailed", "image"] as const;
    expect(keys.map((key) => en[key])).toEqual([
      "Insert image",
      "The picture could not be added",
      "Image",
    ]);
    expect(keys.map((key) => ja[key])).toEqual([
      "画像を挿入",
      "画像を追加できませんでした",
      "画像",
    ]);
  });

  it("has the same words in English and Japanese, none of them empty", () => {
    expect(Object.keys(ja).sort()).toEqual(Object.keys(en).sort());
    for (const words of [en, ja]) {
      for (const word of Object.values(words)) expect(word.trim()).not.toBe("");
    }
  });
});
