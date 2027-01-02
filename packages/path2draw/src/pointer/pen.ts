import { fittedPathData, penTolerance } from "../core/bezier.ts";
import { newShapeId, type Style, topZ } from "../core/index.ts";
import type { PenToolOptions } from "../publicInterface.ts";
import {
  checkOptionalColor,
  checkOptionalNonNegative,
  checkOptionalPositive,
  defineTool,
  lineStyleOf,
  type Tool,
  type ToolFunction,
} from "./tool.ts";
import type { PointerSample } from "./track.ts";

export type { PenToolOptions };

const styleOf = (strokeStyle: string, lineWidth: number, fillStyle: string | null): Style => ({
  strokeStyle,
  lineWidth,
  lineCap: "round",
  lineJoin: "round",
  ...(fillStyle !== null ? { fillStyle } : {}),
});

export function penTool(options: PenToolOptions = {}): Tool {
  checkOptionalColor("penTool", "strokeStyle", options.strokeStyle);
  checkOptionalPositive("penTool", "lineWidth", options.lineWidth);
  checkOptionalNonNegative("penTool", "minDistance", options.minDistance);
  return defineTool(penFunction(options));
}

function penFunction(options: PenToolOptions): ToolFunction {
  const minDistance = options.minDistance ?? 0.75;
  return (first, env) => {
    const { store } = env;
    const pen = lineStyleOf(options, env);
    const fillStyle = env.fill?.() ?? null;
    const id = newShapeId();
    const z = env.topZ?.() ?? topZ(store.getScene());
    const points: number[] = [];
    const pressures: number[] = [];
    let sent = 0;
    let sentPressures = 0;
    // The stroke is gone (for example, someone else deleted it): stop writing
    let gone = false;
    const step = store.beginStep();

    const add = (s: PointerSample): void => {
      const n = points.length;
      if (
        n >= 2 &&
        Math.hypot(s.x - (points[n - 2] as number), s.y - (points[n - 1] as number)) < minDistance
      )
        return;
      points.push(s.x, s.y);
      // Only a pen reports pressure (a mouse is fixed at 0.5 while pressed; touch depends on the device)
      if (s.pressure !== null) pressures.push(s.pressure);
    };

    const flush = (): void => {
      if (gone || points.length === sent) return;
      const ps = pressures.length > 0 ? pressures.slice(sentPressures) : undefined;
      if (!store.appendPoints(id, points.slice(sent), ps)) {
        gone = true;
        return;
      }
      sent = points.length;
      sentPressures = pressures.length;
    };

    add(first);
    // The width follows the average pressure, which is only known at the end. While drawing, it is the set width
    store.apply({
      op: "put",
      shape: {
        type: "stroke",
        id,
        z,
        style: styleOf(pen.strokeStyle, pen.lineWidth, fillStyle),
        points: [...points],
        ...(pressures.length > 0 ? { pressures: [...pressures] } : {}),
      },
    });
    sent = points.length;
    sentPressures = pressures.length;

    return {
      move(samples) {
        for (const s of samples) add(s);
        flush();
      },
      end(last) {
        // Reach the release point. A pen reports pressure 0 at release, so it is not added
        if (last.pressure === null) add(last);
        flush();
        if (!gone) {
          const pts = points.length === 2 ? [...points, ...points] : points;
          const pressured = pressures.length * 2 === points.length;
          const average = pressured ? pressures.reduce((a, b) => a + b, 0) / pressures.length : 0.5;
          const lineWidth = pressured
            ? Math.round(pen.lineWidth * (0.4 + 1.2 * average) * 100) / 100
            : pen.lineWidth;
          const tolerance = penTolerance(lineWidth, env.unitsPerPixel?.());
          store.apply({
            op: "put",
            shape: {
              type: "path",
              id,
              z,
              style: styleOf(pen.strokeStyle, lineWidth, fillStyle),
              d: (env.paths?.fitted ?? fittedPathData)(pts, tolerance),
            },
          });
        }
        step.commit();
      },
      cancel() {
        try {
          step.cancel();
        } catch {
          // nothing to revert
        }
      },
    };
  };
}
