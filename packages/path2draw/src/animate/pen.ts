import { arcToCubics, split } from "../core/bezier.ts";
import { type Bounds, commandsBounds } from "../core/bounds.ts";
import { formatNumber } from "../core/commands.ts";
import { strokeReach } from "../core/drawn-bounds.ts";
import { groupsOf, type Path, pathsOf } from "../core/groups.ts";
import { imageOf } from "../core/image.ts";
import { IDENTITY } from "../core/matrix.ts";
import { parsePathData } from "../core/parse.ts";
import { sortedShapes } from "../core/patch.ts";
import { resolveStyle } from "../core/style.ts";
import { lineHeightOf, textLines } from "../core/text.ts";
import type { Scene, Shape, ShapeMotion, ShapeText } from "../core/types.ts";
import { type Attributes, element, linkTo } from "../svg/markup.ts";
import { MOVING } from "../svg/render-svg.ts";
import { backwards, type Stop } from "./cycle.ts";
import { isPainted, type Motions, type Moving, progressAt } from "./motion.ts";

type Segment = readonly number[];

/** A line the pen draws without leaving the paper. */
interface Line {
  readonly segments: readonly Segment[];
  /** How far along the line each step of each segment ends */
  readonly steps: readonly (readonly number[])[];
  readonly length: number;
  readonly closed: boolean;
  readonly d: string;
}

/** What comes into sight from left to right: a fill, a picture or a line of text. */
interface Band extends Bounds {
  /** Where the pen ends; the rest, up to `width`, is for a wider font, and comes into sight at the end */
  readonly swept: number;
}

/** One movement of the pen, in the units of the shape before its `transform`. */
type Mark = { readonly work: number } & (
  | { readonly line: Line; readonly band?: undefined }
  | { readonly band: Band; readonly line?: undefined }
);

/** A mark, and the part (0 to 1) of the motion in which the pen makes it. */
type TimedMark = Mark & { readonly from: number; readonly to: number };

interface Drawn {
  readonly motion: ShapeMotion;
  readonly marks: readonly TimedMark[];
}

const STEPS = 16;
const n = (value: number): string => formatNumber(value, 3);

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

function pathDataOf(segments: readonly Segment[]): string {
  const start = segments[0] ? `M${n(segments[0][0] as number)} ${n(segments[0][1] as number)}` : "";
  return start + segments.map(onlyTheWay).join("");
}

const onlyTheWay = (segment: Segment): string =>
  ({ 4: "L", 6: "Q", 8: "C" })[segment.length as 4 | 6 | 8] + segment.slice(2).map(n).join(" ");

function linesOf(d: string): Line[] {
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
function startOf({ segments, steps, length }: Line, share: number): Segment[] {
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

function bandsOfText({ value, size }: Readonly<ShapeText>, { x, width }: Bounds): Band[] {
  const FIRST_WIDE_CHARACTER = 0x1100;
  const NARROW = 0.55;
  const ROOM = 0.1;
  const widths = textLines(value).map((line) =>
    [...line.trimEnd()].reduce(
      (sum, c) => sum + ((c.codePointAt(0) as number) < FIRST_WIDE_CHARACTER ? NARROW : 1),
      0,
    ),
  );
  const widest = Math.max(...widths);
  return widths.flatMap((of, i) =>
    of
      ? {
          x: x - ROOM * size,
          y: lineHeightOf(size) * i - ROOM * size,
          // The font of another device can be wider
          width: 2 * width + size,
          height: lineHeightOf(size) + 2 * ROOM * size,
          swept: (width * of) / widest + 2 * ROOM * size,
        }
      : [],
  );
}

const marksOfShapes = new WeakMap<Shape, readonly Mark[]>();

function marksOf(shape: Shape): readonly Mark[] {
  const known = marksOfShapes.get(shape);
  if (known) return known;
  const marks: Mark[] = [];
  if (shape.type === "path") {
    const { fill, stroke } = resolveStyle(shape.style);
    const image = imageOf(shape);
    const [a, b, c, d] = shape.transform ?? IDENTITY;
    const scale = Math.sqrt(Math.abs(a * d - b * c));
    if (stroke && !shape.text && !image) {
      for (const line of linesOf(shape.d)) {
        marks.push({ line, work: Math.max(line.length, stroke.width) * scale });
      }
    }
    const box = commandsBounds(parsePathData(shape.d).commands);
    if (box && shape.text) {
      const WORK_OF_LETTERS = 3;
      for (const band of bandsOfText(shape.text, box)) {
        marks.push({ band, work: WORK_OF_LETTERS * band.swept * scale });
      }
    } else if (box && (fill || image)) {
      const [x, y, width, height] = [box.x - 1, box.y - 1, box.width + 2, box.height + 2];
      marks.push({ band: { x, y, width, height, swept: width }, work: (width + height) * scale });
    }
  }
  marksOfShapes.set(shape, marks);
  return marks;
}

export const isDraw = ({ motion }: Moving): boolean => motion.type === "draw";

const isTakenAway = (motion: ShapeMotion): boolean => motion.type === "draw" && motion.to === "out";

/** The shapes the pen draws, by their id: those of a group one after the other. */
export function drawnByThePen(
  scene: Pick<Scene, "shapes">,
  motions: Motions,
): ReadonlyMap<string, Drawn> {
  const drawn = new Map<string, Drawn>();
  const draw = ({ motion }: Pick<Moving, "motion">, shapes: readonly Shape[]) => {
    if (motion.type === "draw" && motion.order === "together" && shapes.length > 1) {
      for (const shape of shapes) draw({ motion }, [shape]);
      return;
    }
    const mine = shapes.filter((shape) => isPainted(shape) && !drawn.has(shape.id));
    const all = mine.reduce(
      (sum, shape) => marksOf(shape).reduce((of, { work }) => of + work, sum),
      0,
    );
    let done = 0;
    for (const shape of mine) {
      const marks = marksOf(shape).map((mark) => {
        const from = done / all;
        done += mark.work;
        return { ...mark, from, to: done / all };
      });
      drawn.set(shape.id, { motion, marks });
    }
  };
  const groups = [...motions.groups].filter(([, moving]) => isDraw(moving));
  if (groups.length) {
    const members = groupsOf(sortedShapes(scene));
    const depth = (path: Path) => pathsOf({ groups: path.split("/") }).length;
    groups.sort(([a], [b]) => depth(a) - depth(b));
    for (const [path, moving] of groups) draw(moving, members.get(path) ?? []);
  }
  for (const [id, moving] of motions.shapes) {
    if (isDraw(moving)) draw(moving, [scene.shapes[id] as Shape]);
  }
  return drawn;
}

/** What the canvas draws of the shape at a time: `undefined` for all of it. */
export function partAt(
  { motion, marks }: Drawn,
  seconds: number,
): { readonly d: string; readonly clip: readonly Bounds[] } | undefined {
  const played = progressAt(motion, seconds);
  const progress = isTakenAway(motion) ? 1 - played : played;
  if (progress >= 1) return undefined;
  let d = "";
  const clip: Bounds[] = [];
  for (const { line, band, from, to } of marks) {
    if (progress <= from) continue;
    const share = Math.min(1, (progress - from) / (to - from));
    if (line) d += share < 1 ? pathDataOf(startOf(line, share)) : line.d;
    else clip.push(share < 1 ? { ...band, width: band.swept * share } : band);
  }
  return { d, clip };
}

/**
 * The masks that let the SVG show what the pen has drawn: every mark is a white line in a mask, and
 * its one dash, as long as the line, comes in along it.
 */
export function masksOf(
  shape: Shape,
  { motion, marks }: Drawn,
  animationOf: (stops: readonly Stop[]) => Element[],
) {
  const { stroke } = resolveStyle(shape.style);
  const ink = (
    d: string,
    attributes: Attributes,
    length: number,
    swept: number,
    mark: TimedMark,
  ) => {
    // Longer than the line, whatever length the browser finds
    const dash = length * 1.02 + 1;
    const end = Math.min(mark.to, 0.9999);
    const start = Math.max(0, Math.min(mark.from, end - 0.00001));
    const stop = (at: number, offset: number): Stop => ({ at, value: [Number(n(offset))] });
    const drawing = [
      ...(start ? [stop(0, dash + 1)] : []),
      stop(start, dash + 1),
      stop(end, dash - swept),
      ...(end < 0.9999 ? [stop(end + 0.0001, 0)] : []),
      stop(1, 0),
    ];
    const animation = animationOf(isTakenAway(motion) ? backwards(drawing) : drawing);
    return element(
      "path",
      {
        d,
        ...attributes,
        "stroke-dasharray": `${n(dash)} ${n(dash + 2)}`,
        class: MOVING,
      },
      animation,
    );
  };
  const contents: Record<"line" | "fill", Element[]> = { line: [], fill: [] };
  for (const mark of marks) {
    if (mark.line) {
      if (!stroke) continue;
      const { line } = mark;
      const width = stroke.width + 1;
      // Past the start of a closed line, so that its corner there is whole
      const again = line.closed ? Math.min(1, width / line.length) : 0;
      const d =
        pathDataOf(line.segments) + (again ? startOf(line, again).map(onlyTheWay).join("") : "");
      const attributes = {
        "stroke-width": n(width),
        "stroke-linecap": stroke.cap,
        "stroke-linejoin": stroke.join,
        "stroke-miterlimit": n(stroke.miterLimit),
      };
      contents.line.push(ink(d, attributes, line.length * (1 + again), line.length, mark));
    } else {
      const { x, y, width, height, swept } = mark.band;
      const d = `M${n(x)} ${n(y + height / 2)}h${n(width)}`;
      contents.fill.push(ink(d, { "stroke-width": n(height) }, width, swept, mark));
    }
  }
  const box = (shape.type === "path" && commandsBounds(parsePathData(shape.d).commands)) || {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  const text = shape.type === "path" && shape.text;
  const room = 1 + (text ? box.width + box.height + text.size : stroke ? strokeReach(stroke) : 0);
  const area = {
    x: n(box.x - room),
    y: n(box.y - room),
    width: n(box.width + 2 * room),
    height: n(box.height + 2 * room),
  };
  const nameOfMask = (of: "line" | "fill") => `p2d-${of}-${shape.id}`;
  const mask = (of: "line" | "fill") =>
    contents[of].length
      ? [
          element("mask", { id: nameOfMask(of), maskUnits: "userSpaceOnUse", ...area }, [
            element("g", { fill: "none", stroke: "#fff" }, contents[of]),
          ]),
        ]
      : [];
  return {
    markup: [...mask("fill"), ...mask("line")],
    fill: linkTo(nameOfMask("fill")),
    line: linkTo(nameOfMask("line")),
  };
}
