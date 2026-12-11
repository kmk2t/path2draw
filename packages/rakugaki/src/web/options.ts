import { eraserTool } from "path2draw";
import type { DrawingAppOptions } from "path2draw/ui";
import { MAX_HEIGHT as PAPER_HEIGHT, MAX_WIDTH as PAPER_WIDTH } from "../svg.ts";
import type { Lang, Text } from "./text.ts";

const ERASER_RADIUS = 20;
const ERASER_RADIUS_TOUCH = 44;
const RED = "#c81e1e";
const MIN_SCALE = 0.5;

export function imageScale(width: number, height: number, fit: "contain" | "width"): number {
  const k =
    fit === "width" ? width / PAPER_WIDTH : Math.max(width / PAPER_WIDTH, height / PAPER_HEIGHT);
  return Math.max(MIN_SCALE, k);
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function appOptions(
  text: Text,
  lang: Lang,
  coarse: boolean,
  image?: { scale: number },
  colors?: readonly string[],
): DrawingAppOptions {
  const k = image?.scale ?? 1;
  const thin = round1(5 * k);
  return {
    tools: [
      "pen",
      "line",
      "rect",
      {
        id: "eraser",
        make: () =>
          eraserTool({
            radius: (e) => (e.pointerType === "touch" ? ERASER_RADIUS_TOUCH : ERASER_RADIUS) * k,
          }),
      },
      image
        ? {
            id: "partEraser",
            make: ({ reach }) => eraserTool({ part: true, radius: (e) => reach(e) * k }),
          }
        : "partEraser",
      "move",
      "edit",
    ],
    colors: colors
      ? [...colors]
      : [
          { value: "#111111", label: text.black },
          { value: RED, label: text.red },
          { value: "#1d4ed8", label: text.blue },
          { value: "#15803d", label: text.green },
        ],
    ...(image && !colors ? { color: RED } : {}),
    lineWidths: [
      { value: thin, label: text.thin },
      { value: round1(14 * k), label: text.thick },
    ],
    lineWidth: thin,
    layers: false,
    export: false,
    shortcuts: "window",
    theme: "light",
    lang,
    labels: {
      undo: text.undo,
      redo: text.redo,
      clear: text.clear,
      drawHere: coarse ? text.hint : text.hintMouse,
    },
  };
}
