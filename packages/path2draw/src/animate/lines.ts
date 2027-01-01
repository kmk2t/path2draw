import { arcToCubics, split } from "../core/bezier.ts";
import { formatNumber } from "../core/commands.ts";
import { parsePathData } from "../core/parse.ts";

export type Segment = readonly number[];

/** A line the pen draws without leaving the paper. */
export interface Line {
  readonly segments: readonly Segment[];
  /** How far along the line each step of each segment ends */
  readonly steps: readonly (readonly number[])[];
  readonly length: number;
  readonly closed: boolean;
  readonly d: string;
}

const STEPS = 16;
export const n = (value: number): string => formatNumber(value, 3);

function lineOf(segments: readonly Segment[], closed: boolean): Line {
  let length = 0;
  const steps = segments.map((segment) => {
    let [x, y] = segment as [number, number];
    const count = segment.length > 4 ? STEPS : 1;
    return Array.from({ length: count }, (_, i) => {
      const [toX, toY] = split(segment, (i + 1) / count)[0].slice(-2) as [number, number];
      length += Math.hypot(toX - x, toY - y);
      [x, y] = [toX, toY];
      return length;
    });
  });
  return { segments, steps, length, closed, d: pathDataOf(segments) + (closed ? "Z" : "") };
}

export function pathDataOf(segments: readonly Segment[]): string {
  const start = segments[0] ? `M${n(segments[0][0] as number)} ${n(segments[0][1] as number)}` : "";
  return start + segments.map(onlyTheWay).join("");
}

export const onlyTheWay = (segment: Segment): string =>
  ({ 4: "L", 6: "Q", 8: "C" })[segment.length as 4 | 6 | 8] + segment.slice(2).map(n).join(" ");

export function linesOf(d: string): Line[] {
  const lines: Line[] = [];
  let segments: Segment[] = [];
  let [startX, startY, x, y] = [0, 0, 0, 0];
  const end = (closed: boolean) => {
    if (segments.length) lines.push(lineOf(segments, closed));
    segments = [];
  };
  for (const command of parsePathData(d).commands) {
    if (command[0] === "Z") {
      if (x !== startX || y !== startY) segments.push([x, y, startX, startY]);
      end(true);
      [x, y] = [startX, startY];
      continue;
    }
    const to = command.slice(-2) as [number, number];
    if (command[0] === "M") {
      end(false);
      [startX, startY] = to;
    } else if (command[0] === "A") {
      const [, rx, ry, rotation, largeArc, sweep] = command;
      segments.push(...arcToCubics(x, y, rx, ry, rotation, largeArc, sweep, ...to));
    } else segments.push([x, y, ...(command.slice(1) as number[])]);
    [x, y] = to;
  }
  end(false);
  return lines;
}

/** The segments of the first `share` (0 to 1) of the line. */
export function startOf({ segments, steps, length }: Line, share: number): Segment[] {
  const goal = length * share;
  const last = steps.findIndex((ends) => (ends.at(-1) as number) >= goal);
  if (last < 0) return [...segments];
  const ends = steps[last] as readonly number[];
  const step = ends.findIndex((end) => end >= goal);
  const before = ends[step - 1] ?? steps[last - 1]?.at(-1) ?? 0;
  const inStep = (goal - before) / ((ends[step] as number) - before || 1);
  const [start] = split(segments[last] as Segment, (step + inStep) / ends.length);
  return [...segments.slice(0, last), start];
}
