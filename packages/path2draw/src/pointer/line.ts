import { newShapeId, type Patch, PathData, topZ } from "../core/index.ts";
import type { LineToolOptions } from "../publicInterface.ts";
import {
  checkOptionalColor,
  checkOptionalLineCap,
  checkOptionalNonNegative,
  checkOptionalPositive,
  defineTool,
  lineStyleOf,
  type Tool,
  type ToolFunction,
} from "./tool.ts";

export type { LineToolOptions };

export function lineTool(options: LineToolOptions = {}): Tool {
  checkOptionalColor("lineTool", "strokeStyle", options.strokeStyle);
  checkOptionalPositive("lineTool", "lineWidth", options.lineWidth);
  checkOptionalLineCap("lineTool", options.lineCap);
  checkOptionalNonNegative("lineTool", "minLength", options.minLength);
  return defineTool(lineFunction(options));
}

function lineFunction(options: LineToolOptions): ToolFunction {
  const { lineCap = "round", minLength = 2 } = options;
  return (first, env) => {
    const { store, setDraft } = env;
    const { strokeStyle, lineWidth } = lineStyleOf(options, env);
    const x0 = first.x;
    const y0 = first.y;
    const id = newShapeId();

    const put = (x1: number, y1: number): Patch => {
      const path = new PathData();
      path.moveTo(x0, y0);
      path.lineTo(x1, y1);
      return {
        op: "put",
        shape: {
          type: "path",
          id,
          z: topZ(store.getScene()),
          d: path.toString(),
          style: { strokeStyle, lineWidth, lineCap, lineJoin: "round" },
        },
      };
    };

    const tooShort = (x1: number, y1: number): boolean => Math.hypot(x1 - x0, y1 - y0) < minLength;

    return {
      move(samples) {
        const last = samples.at(-1);
        if (!last) return;
        setDraft(tooShort(last.x, last.y) ? [] : [put(last.x, last.y)]);
      },
      end(sample) {
        setDraft([]);
        if (tooShort(sample.x, sample.y)) return;
        const step = store.beginStep();
        store.apply(put(sample.x, sample.y));
        step.commit();
      },
      cancel() {
        setDraft([]);
      },
    };
  };
}
