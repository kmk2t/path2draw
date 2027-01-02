import { describe, expect, it } from "vitest";
import { en, ja, type Labels, resolveLabels } from "./labels.ts";

const PLAIN_WORDS = [
  ["shapes", "Shapes", "図形"],
  ["rect", "Rectangle", "四角"],
  ["roundRect", "Rounded rectangle", "角丸四角"],
  ["ellipse", "Circle", "円"],
  ["erasers", "Eraser", "消しゴム"],
  ["eraser", "Erase whole lines", "まるごと消す"],
  ["partEraser", "Erase where you rub", "なぞった所だけ消す"],
  ["clear", "New page", "新しいページ"],
  ["cleared", "Started a new page", "新しいページにしました"],
  ["insertImage", "Insert image", "画像を入れる"],
  ["imageFailed", "This image could not be read", "この画像は読み込めませんでした"],
  [
    "openFailed",
    "The saved drawing could not be opened. It is kept as it was",
    "保存した絵を開けませんでした。元の絵はそのまま残しています",
  ],
  [
    "saveFailed",
    "The drawing could not be kept here. Save it as a file",
    "絵をここに残せませんでした。ファイルに保存してください",
  ],
  ["saveFileFailed", "Could not save the file", "ファイルを保存できませんでした"],
  ["convertToShapes", "Convert to shapes", "図形に変換"],
  ["convertToShapesCaption", "To shapes", "図形に変換"],
  [
    "convertNotLoaded",
    "Could not load Convert to shapes. Press it again.",
    "図形に変換する準備を読み込めませんでした。もう一度押してください",
  ],
  ["convert", "Convert", "変換"],
  ["traceMethod", "Method", "取り方"],
  ["traceLineart", "Line art", "線画"],
  ["traceCutout", "Cutout", "切り抜き"],
  ["tracePhoto", "Photo", "写真"],
  ["traceColors", "Colors", "色の数"],
  ["blackAndWhite", "Black and white", "白黒"],
  ["colorCount", "{count} colors", "{count} 色"],
  ["detail", "Detail", "細かさ"],
  ["converting", "Converting…", "変換しています…"],
  ["shapeCount", "Shapes: {count}", "図形 {count} 個"],
  ["imageCount", "Images: {count}", "画像 {count} 枚"],
  [
    "onlyBackground",
    "Only a background was found, so there is nothing to convert",
    "背景しか見つからないので、図形にできません",
  ],
  ["download", "Save", "保存"],
  ["downloadPng", "Save as PNG image", "PNG 画像で保存"],
  ["downloadSvg", "Save as SVG (sharp at any size)", "SVG で保存（拡大してもきれい）"],
  ["copyImage", "Copy image", "画像をコピー"],
  ["share", "Share…", "共有…"],
  ["copied", "Copied", "コピーしました"],
  ["copyFailed", "Could not copy", "コピーできませんでした"],
  ["shareFailed", "Could not share", "共有できませんでした"],
  ["addToSelection", "Select more", "追加で選ぶ"],
  ["align", "Align", "整列"],
  ["alignLeft", "Align left", "左揃え"],
  ["alignCenter", "Align center", "左右中央揃え"],
  ["alignRight", "Align right", "右揃え"],
  ["alignTop", "Align top", "上揃え"],
  ["alignMiddle", "Align middle", "上下中央揃え"],
  ["alignBottom", "Align bottom", "下揃え"],
  ["spaceHorizontally", "Space evenly across", "左右に整列"],
  ["spaceVertically", "Space evenly down", "上下に整列"],
  ["angle", "Angle", "角度"],
  ["shapePoints", "Points", "点を編集"],
  ["morphBefore", "Edit before", "変更前を編集"],
  ["morphAfter", "Edit after", "変更後を編集"],
  ["editText", "Edit text", "文字を直す"],
  ["customColor", "Another color", "ほかの色"],
  ["customLineWidth", "Width", "太さ"],
  ["colorDetails", "Custom", "カスタム"],
  ["moreStyles", "Opacity, dashes and more", "不透明度・線の種類など"],
  ["colorFormat", "Color format", "色の書き方"],
  ["resetZoom", "Back to 100%", "100% に戻す"],
  ["fitAll", "Show everything", "全体を表示"],
  ["noShapes", "Nothing drawn yet", "まだ何も描いていません"],
  ["mixed", "Mixed", "いろいろ"],
  [
    "needStrokeOrFill",
    "Line and fill cannot both be None",
    "線と塗りの両方を「なし」にはできません",
  ],
  ["styleDetails", "Dashes and corners", "線の種類・角の形"],
  ["dash", "Line style", "線の種類"],
  ["dashCustom", "Your own", "数値で指定"],
  ["dashOffset", "Dash shift", "破線のずらし"],
  ["capRound", "Round", "丸い"],
  ["capSquare", "Square", "四角"],
  ["lineJoin", "Corners", "角の形"],
  ["joinMiter", "Sharp", "とがる"],
  ["joinRound", "Round", "丸い"],
  ["joinBevel", "Bevel", "切り落とす"],
  ["miterLimit", "Sharpness limit", "とがりの上限"],
  ["fillRule", "Overlaps", "重なった所"],
  ["fillNonzero", "Filled", "塗る"],
  ["fillEvenodd", "Cut out", "抜く"],
  ["selectionSettings", "Settings of the selection", "選んだ図形の設定"],
  ["styleTab", "Style", "スタイル"],
  ["positionTab", "Position", "位置と形"],
  ["effects", "Effects", "効果"],
  ["shadow", "Shadow", "影"],
  ["shadowOn", "On", "付ける"],
  ["blur", "Blur", "ぼかし"],
  ["grayscale", "Grayscale", "白黒"],
  ["sepia", "Sepia", "セピア"],
  ["brightness", "Brightness", "明るさ"],
  ["contrast", "Contrast", "コントラスト"],
  ["resetEffects", "Reset effects", "効果を全部外す"],
  ["play", "Play", "再生"],
  ["stop", "Stop", "停止"],
  ["motion", "Motion", "動き"],
  ["motionKind", "Kind", "種類"],
  ["motionMove", "Move", "移動"],
  ["motionRotate", "Rotate", "回転"],
  ["motionScale", "Scale", "拡大・縮小"],
  ["motionFade", "Fade", "フェード"],
  ["motionBlink", "Blink", "点滅"],
  ["motionTurns", "Turns", "回る数"],
  ["motionTimes", "Scale", "倍率"],
  ["fadeIn", "In", "現れる"],
  ["fadeOut", "Out", "消える"],
  ["fadeInOut", "In & out", "両方"],
  ["motionStay", "Stay (s)", "消えるまで（秒）"],
  ["motionEasing", "Easing", "イージング"],
  ["easeLinear", "Even", "一定"],
  ["easeIn", "Speed up", "加速"],
  ["easeOut", "Slow down", "減速"],
  ["easeInOut", "Smooth", "なめらか"],
  ["motionDuration", "Duration (s)", "長さ（秒）"],
  ["motionDelay", "Delay (s)", "始まるまで（秒）"],
  ["motionRepeat", "Repeat", "くり返し"],
  ["repeatOnce", "Once", "1 回"],
  ["repeatLoop", "Loop", "ずっと"],
  ["motionDraw", "Draw", "描く"],
  ["motionMorph", "Morph", "モーフ"],
  ["makeMorph", "Morph the lower shape into the upper one", "下の図形を上の図形に変える"],
  ["splitMorph", "Split into two shapes to edit", "2つの図形に分けて編集"],
  ["drawOrder", "Order", "描く順番"],
  ["drawInSequence", "One by one", "順番に"],
  ["drawTogether", "Together", "同時に"],
  ["repeatAlternate", "Back & forth", "行き来"],
  ["previewMotion", "Preview", "試しに再生"],
  ["removeMotion", "Remove", "動きを外す"],
  ["filter", "Filter", "フィルター"],
  ["filterGlitch", "Glitch", "グリッチ"],
  ["filterMosaic", "Mosaic", "モザイク"],
  ["filterAmount", "Strength", "強さ"],
  ["filterChange", "Change", "変化"],
  ["filterSteady", "Steady", "そのまま"],
  ["filterWeaker", "Weaker", "弱まる"],
  ["filterStronger", "Stronger", "強まる"],
  ["filterStay", "Clear for (s)", "元の絵のまま（秒）"],
  ["removeFilter", "Remove filter", "フィルターを外す"],
  ["pathData", "Shape data (SVG path)", "形のデータ（SVG パス）"],
  ["points", "Points", "点"],
  ["closePath", "Close the line", "線を閉じる"],
  ["openPath", "Open the line", "線を開く"],
  ["editPoints", "Edit points", "点を編集"],
  ["cancel", "Cancel", "キャンセル"],
] as const satisfies readonly (readonly [keyof Labels, string, string])[];

describe("labels", () => {
  it.each(PLAIN_WORDS)("says %s in plain words, in both languages", (key, english, japanese) => {
    expect([en[key], ja[key]]).toEqual([english, japanese]);
  });

  it("keeps the new default words beside the one word that labels gives", () => {
    const words = resolveLabels("ja", { eraser: "けしゴム" });
    expect([words.eraser, words.partEraser, words.erasers]).toEqual([
      "けしゴム",
      "なぞった所だけ消す",
      "消しゴム",
    ]);
  });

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
      "Another color",
    ]);
    expect([en.customLineWidth, ja.customLineWidth]).toEqual(["Width", "太さ"]);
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
      "Rectangle",
      "Rounded rectangle",
      "Circle",
      "Erase whole lines",
      "Erase where you rub",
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

  it("name the buttons of the size of a text, in both languages", () => {
    expect([en.smallerText, en.largerText]).toEqual(["Smaller text", "Larger text"]);
    expect([ja.smallerText, ja.largerText]).toEqual(["文字を小さく", "文字を大きく"]);
  });

  it("name the button that inserts a picture, its failure and a picture in the list, in both languages", () => {
    const keys = ["insertImage", "imageFailed", "image"] as const;
    expect(keys.map((key) => en[key])).toEqual([
      "Insert image",
      "This image could not be read",
      "Image",
    ]);
    expect(keys.map((key) => ja[key])).toEqual([
      "画像を入れる",
      "この画像は読み込めませんでした",
      "画像",
    ]);
  });

  it("has the same words in English and Japanese, none of them empty but the hint", () => {
    expect(Object.keys(ja).sort()).toEqual(Object.keys(en).sort());
    for (const words of [en, ja]) {
      const empty = Object.entries(words).filter(([, word]) => word.trim() === "");
      expect(empty).toEqual([["drawHere", ""]]);
    }
  });
});
