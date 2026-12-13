import { newShapeId, PathData, type PathShape, topZ } from "../core/index.ts";
import { parsePathData } from "../core/parse.ts";
import type { LineToolOptions } from "./line.ts";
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

const DOUBLE = 350;

export function polylineTool(options: LineToolOptions = {}): Tool {
  checkOptionalColor("polylineTool", "strokeStyle", options.strokeStyle);
  checkOptionalPositive("polylineTool", "lineWidth", options.lineWidth);
  checkOptionalLineCap("polylineTool", options.lineCap);
  checkOptionalNonNegative("polylineTool", "minLength", options.minLength);
  const { lineCap = "round", minLength = 2 } = options;
  let id: string | null = null;
  let releasedAt = 0;

  const fn: ToolFunction = (first, env) => {
    const { store, setDraft } = env;
    const { strokeStyle, lineWidth } = lineStyleOf(options, env);
    const scene = store.getScene();
    let points: number[] = [];
    const shape = id === null ? undefined : scene.shapes[id];
    if (shape?.type === "path" && !shape.transform) {
      const commands = parsePathData(shape.d).commands;
      if (commands.every((c) => c[0] === "M" || c[0] === "L"))
        points = commands.flatMap((c) => c.slice(1) as number[]);
    }
    if (points.length === 0) id = null;
    const n = points.length;
    const fillStyle = n === 0 ? (env.fill?.() ?? null) : (shape?.style.fillStyle ?? null);
    const lastX = points[n - 2] as number;
    const lastY = points[n - 1] as number;
    const reach = (first.pointerType === "touch" ? 24 : 12) * (env.unitsPerPixel?.() ?? 1);
    const ends =
      n > 0 &&
      first.event.timeStamp - releasedAt <= DOUBLE &&
      Math.hypot(first.x - lastX, first.y - lastY) <= reach;

    const dOf = (pts: readonly number[], close = false): string => {
      const path = new PathData();
      for (let i = 0; i < pts.length; i += 2) {
        if (i) path.lineTo(pts[i] as number, pts[i + 1] as number);
        else path.moveTo(pts[0] as number, pts[1] as number);
      }
      if (close) path.closePath();
      return path.toString();
    };
    const added = (x: number, y: number): number[] => {
      if (n === 0) return [first.x, first.y, x, y];
      const dot = n === 4 && points[0] === points[2] && points[1] === points[3];
      return [...(dot ? points.slice(0, 2) : points), x, y];
    };
    const shapeOf = (shapeId: string, pts: number[]): PathShape => ({
      type: "path",
      id: shapeId,
      z: topZ(scene),
      d: dOf(pts),
      style: {
        strokeStyle,
        lineWidth,
        lineCap,
        lineJoin: "round",
        ...(fillStyle !== null ? { fillStyle } : {}),
      },
    });

    let went = false;
    return {
      move(samples) {
        const last = samples.at(-1);
        if (!last || ends) return;
        if (Math.hypot(last.x - first.x, last.y - first.y) >= minLength) went = true;
        setDraft([{ op: "put", shape: shapeOf(id ?? "draft", added(last.x, last.y)) }]);
      },
      end(sample) {
        setDraft([]);
        releasedAt = sample.event.timeStamp;
        if (ends) {
          id = null;
          return;
        }
        const step = store.beginStep();
        if (n === 0) {
          const long = Math.hypot(sample.x - first.x, sample.y - first.y) >= minLength;
          if (long || !went) {
            id = newShapeId();
            const { x, y } = long ? sample : first;
            store.apply({ op: "put", shape: shapeOf(id, added(x, y)) });
          }
        } else if (
          n >= 6 &&
          Math.hypot(sample.x - (points[0] as number), sample.y - (points[1] as number)) <= reach
        ) {
          const fillNow = env.fill?.() ?? null;
          store.apply({
            op: "update",
            id: id as string,
            props: {
              d: dOf(points, true),
              ...(shape && fillNow !== null && shape.style.fillStyle === undefined
                ? { style: { ...shape.style, fillStyle: fillNow } }
                : {}),
            },
          });
          id = null;
        } else if (Math.hypot(sample.x - lastX, sample.y - lastY) >= minLength) {
          store.apply({
            op: "update",
            id: id as string,
            props: { d: dOf(added(sample.x, sample.y)) },
          });
        }
        step.commit();
      },
      cancel() {
        setDraft([]);
      },
    };
  };
  return defineTool(fn, {
    finish() {
      const had = id !== null;
      id = null;
      return had;
    },
  });
}
