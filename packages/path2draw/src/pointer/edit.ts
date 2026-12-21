import {
  joinCubics,
  nearestT,
  pointAt,
  quadToCubic,
  relativePathData,
  split,
  type Writable,
} from "../core/bezier.ts";
import { type Command, serializeCommands } from "../core/commands.ts";
import { applyToPoint, IDENTITY, invert, type Matrix } from "../core/matrix.ts";
import { parsePathData } from "../core/parse.ts";
import type { PathShape, Shape, ShapeId, ShapeProps } from "../core/types.ts";
import type { EditToolOptions } from "../publicInterface.ts";
import {
  asPressed,
  DEFAULT_SELECTION_COLOR,
  resizesWithTwoFingers,
  selectedIn,
  strokeFrameAroundSelection,
} from "./frame.ts";
import { ellipseData, roundRectData } from "./shapes.ts";
import { openTextField, type TextField, textFieldLabel } from "./text-field.ts";
import {
  checkOptionalColor,
  checkOptionalNumberOrFunction,
  defineTool,
  type Tool,
} from "./tool.ts";
import type { Drag, PointerSample } from "./track.ts";

export type { EditToolOptions };

type FlatXYPairs = readonly number[];

type XY = readonly [number, number];
type Loose = readonly [string, ...number[]];
type Quad = [number, number, number, number];
type Pull = (dx: number, dy: number) => ShapeProps;

const COS_OF_A_SMOOTH_NODE = Math.cos((10 * Math.PI) / 180);

const xyAt = (list: readonly number[], i: number): XY => [list[i] as number, list[i + 1] as number];
const cubicIn = (matrix: Matrix, cubic: readonly number[]): number[] =>
  cubic.flatMap((n, i) => (i % 2 ? [] : applyToPoint(matrix, n, cubic[i + 1] as number)));

interface Segment {
  command: number;
  from: number;
  to: number;
  cubic: readonly number[];
  curved?: boolean;
}

interface Curve {
  segments: readonly Segment[];
  bend(segment: number, t: number): Pull;
  moveControls?(segment: number, moves: readonly number[]): ShapeProps;
}

const aroundIn = (segments: readonly Segment[], node: number): number[] =>
  segments.flatMap((s, i) => (s.from === node || s.to === node ? [i] : []));

interface Handles {
  spots: FlatXYPairs;
  move(handle: number, dx: number, dy: number): ShapeProps;
  curve?: Curve;
  edgeFrom?: number;
  radiusAt?: number;
  addRemove?: {
    closed?: boolean;
    remove(handle: number): ShapeProps;
    add(segment: number, t: number): ShapeProps;
  };
}

const bendAt = (t: number): number => Math.min(5 / 6, Math.max(1 / 6, t));

type Box = readonly [x0: number, y0: number, x1: number, y1: number];

function boxOfFourCorners(mlllz: readonly Command[]): Box | null {
  const SAME_COORDINATE_WITHIN = 1e-3;
  const [ax, ay, bx, by, cx, cy, dx, dy] = mlllz.flatMap(
    (command) => command.slice(1) as number[],
  ) as [number, number, number, number, number, number, number, number];
  const same = (p: number, q: number) => Math.abs(p - q) < SAME_COORDINATE_WITHIN;
  const edgesAlternate =
    (same(ay, by) && same(bx, cx) && same(cy, dy) && same(dx, ax)) ||
    (same(ax, bx) && same(by, cy) && same(cx, dx) && same(dy, ay));
  const box: Box = [Math.min(ax, cx), Math.min(ay, cy), Math.max(ax, cx), Math.max(ay, cy)];
  const hasSize =
    box[2] - box[0] > SAME_COORDINATE_WITHIN && box[3] - box[1] > SAME_COORDINATE_WITHIN;
  return edgesAlternate && hasSize ? box : null;
}

function sideMovedBy(low: number, high: number, side: number, delta: number): [number, number] {
  const SMALLEST_BOX_SIDE = 2;
  if (!side) return [low, high];
  const fixed = side < 0 ? high : low;
  const from = (side < 0 ? low : high) + delta - fixed;
  const to = fixed + (Math.sign(from) || side) * Math.max(Math.abs(from), SMALLEST_BOX_SIDE);
  return [Math.min(fixed, to), Math.max(fixed, to)];
}

interface BoxShape {
  box: Box;
  radius?: number;
  write(box: Box, radius: number): string;
}

type Arc = Extract<Command, readonly ["A", ...unknown[]]>;

const rectData = ([left, top, right, bottom]: Box): string =>
  serializeCommands(
    [["M", left, top], ["L", right, top], ["L", right, bottom], ["L", left, bottom], ["Z"]],
    3,
  );

function boxOfArcs(commands: readonly Command[], letters: string): BoxShape | null {
  const SAME_COORDINATE_WITHIN = 0.02;
  const near = (p: number, q: number) => Math.abs(p - q) < SAME_COORDINATE_WITHIN;
  const ellipse = letters === "MAAZ";
  if (!ellipse && letters !== "MLALALALAZ") return null;
  const arcs = commands.filter((command): command is Arc => command[0] === "A");
  const [, rx, ry, , , sweep] = arcs[0] as Arc;
  const list: readonly Loose[] = commands;
  const ends = list.flatMap(([letter, ...n]) => (letter === "Z" ? [] : [xyAt(n, n.length - 2)]));
  const [start, ...others] = ends as [XY, ...XY[]];
  const [x, y] = start;
  const xs = ends.map(([px]) => px);
  const ys = ends.map(([, py]) => py);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const right = Math.max(...xs);
  const bottom = Math.max(...ys);
  const arcsAreAlike = arcs.every(
    ([, ax, ay, turn, , s]) => near(ax, rx) && near(ay, ry) && near(turn, 0) && s === sweep,
  );
  const [lastX, lastY] = ends.at(-1) as XY;
  const closed = near(lastX, x) && near(lastY, y);
  const quarterOrStraight = others.every(([px, py], i) => {
    const across = Math.abs(px - (ends[i] as XY)[0]);
    const down = Math.abs(py - (ends[i] as XY)[1]);
    return i % 2 ? near(across, rx) && near(down, rx) : near(across, 0) || near(down, 0);
  });
  const fits = ellipse
    ? near((ends[1] as XY)[1], y) && near(right - left, 2 * rx)
    : near(rx, ry) &&
      quarterOrStraight &&
      2 * rx <= Math.min(right - left, bottom - top) + SAME_COORDINATE_WITHIN;
  if (
    !arcsAreAlike ||
    !closed ||
    !fits ||
    rx < SAME_COORDINATE_WITHIN ||
    ry < SAME_COORDINATE_WITHIN
  ) {
    return null;
  }
  return ellipse
    ? { box: [left, y - ry, right, y + ry], write: (box) => ellipseData(...box) }
    : { box: [left, top, right, bottom], radius: rx, write: (box, r) => roundRectData(...box, r) };
}

function boxHandles(
  [x0, y0, x1, y1]: Box,
  matrix: Matrix,
  unitsPerCssPx: number,
  { write, radius }: Omit<BoxShape, "box">,
): Handles {
  const BOX_EDGE_HANDLE_NEEDS_CSS_PX = 44;
  const BOX_CORNER_HANDLES = 4;
  const RADIUS_HANDLE_AT_LEAST_CSS_PX = 16;
  const SMALLEST_RADIUS = 1;
  const LOW = -1;
  const HIGH = 1;
  const MIDDLE = 0;
  const BOX_HANDLE_SIDES = [
    [LOW, LOW],
    [HIGH, LOW],
    [HIGH, HIGH],
    [LOW, HIGH],
    [MIDDLE, LOW],
    [HIGH, MIDDLE],
    [MIDDLE, HIGH],
    [LOW, MIDDLE],
  ] as const;
  const [a, b, c, d] = matrix;
  const longEnough = (scaleX: number, scaleY: number, length: number) =>
    (Math.hypot(scaleX, scaleY) * length) / unitsPerCssPx >= BOX_EDGE_HANDLE_NEEDS_CSS_PX;
  const wide = longEnough(a, b, x1 - x0);
  const tall = longEnough(c, d, y1 - y0);
  const sides = BOX_HANDLE_SIDES.filter(([sx], i) => i < BOX_CORNER_HANDLES || (sx ? tall : wide));
  const place = (low: number, high: number, side: number) =>
    side < 0 ? low : side > 0 ? high : (low + high) / 2;
  const r = radius ?? 0;
  const rounded = radius !== undefined && wide && tall;
  const radiusSpotFrom = (low: number, high: number, scaleX: number, scaleY: number) =>
    low +
    Math.min(
      (high - low) / 2,
      Math.max(r, (RADIUS_HANDLE_AT_LEAST_CSS_PX * unitsPerCssPx) / Math.hypot(scaleX, scaleY)),
    );
  return {
    spots: [
      ...sides.flatMap(([sx, sy]) => [place(x0, x1, sx), place(y0, y1, sy)]),
      ...(rounded ? [radiusSpotFrom(x0, x1, a, b), radiusSpotFrom(y0, y1, c, d)] : []),
    ],
    edgeFrom: BOX_CORNER_HANDLES,
    ...(rounded && { radiusAt: sides.length }),
    move(handle, dx, dy) {
      if (handle === sides.length) {
        const largest = Math.min(x1 - x0, y1 - y0) / 2;
        return {
          d: write(
            [x0, y0, x1, y1],
            Math.min(largest, Math.max(SMALLEST_RADIUS, r + (dx + dy) / 2)),
          ),
        };
      }
      const [sx, sy] = sides[handle] as (typeof BOX_HANDLE_SIDES)[number];
      const [left, right] = sideMovedBy(x0, x1, sx, dx);
      const [top, bottom] = sideMovedBy(y0, y1, sy, dy);
      return { d: write([left, top, right, bottom], r) };
    },
  };
}

function curvePathHandles(commands: readonly Command[]): Handles {
  const SAME_COORDINATE_WITHIN = 1e-3;
  const spots: number[] = [];
  const segments: Segment[] = [];
  const moveTos: number[] = [];
  let at: XY = [0, 0];
  let subpathStart = at;
  let firstHandleOfSubpath = -1;
  let handleHere = -1;
  commands.forEach((command, i) => {
    const [letter, ...numbers] = command as readonly [string, ...number[]];
    const [x0, y0] = at;
    if (letter === "Z") {
      at = subpathStart;
      if (Math.hypot(x0 - at[0], y0 - at[1]) >= SAME_COORDINATE_WITHIN) {
        segments.push({
          command: i,
          from: handleHere,
          to: firstHandleOfSubpath,
          cubic: quadToCubic(x0, y0, (x0 + at[0]) / 2, (y0 + at[1]) / 2, ...at),
        });
      }
      handleHere = firstHandleOfSubpath;
      return;
    }
    const end = xyAt(numbers, numbers.length - 2);
    const from = handleHere;
    const backToTheStart =
      letter !== "M" &&
      commands[i + 1]?.[0] === "Z" &&
      Math.hypot(end[0] - subpathStart[0], end[1] - subpathStart[1]) < SAME_COORDINATE_WITHIN;
    at = end;
    if (letter === "M") {
      subpathStart = end;
      firstHandleOfSubpath = spots.length / 2;
      moveTos[firstHandleOfSubpath] = i;
    }
    handleHere = backToTheStart ? firstHandleOfSubpath : spots.length / 2;
    if (!backToTheStart) spots.push(...end);
    if (letter !== "M") {
      const quad = letter === "Q" ? numbers : [(x0 + end[0]) / 2, (y0 + end[1]) / 2, ...end];
      segments.push({
        command: i,
        from,
        to: handleHere,
        cubic: letter === "C" ? [x0, y0, ...numbers] : quadToCubic(x0, y0, ...(quad as Quad)),
        curved: letter !== "L",
      });
    }
  });
  const list: readonly Loose[] = commands;
  const closes = (command: number): boolean => list[command]?.[0] === "Z";
  const write = (changes: Map<number, number[]>): ShapeProps => ({
    d: relativePathData(
      list.flatMap((command, i): Loose[] => {
        const numbers = changes.get(i);
        if (!numbers) return [command];
        const written: Loose = [numbers.length < 3 ? command[0] : "C", ...numbers];
        return closes(i) ? [written, ["Z"]] : [written];
      }) as Writable[],
    ),
  });
  const moveControls = (index: number, moves: readonly number[]): ShapeProps => {
    const own = segments[index] as Segment;
    const cubic = own.cubic.map((n, i) => n + (moves[i - 2] ?? 0));
    const changes = new Map([[own.command, cubic.slice(2)]]);
    for (const control of [1, 2] as const) {
      if (!moves[control * 2 - 2] && !moves[control * 2 - 1]) continue;
      const node = control === 1 ? own.from : own.to;
      const next = segments.find(
        (s) => s !== own && s.curved && s.from !== s.to && (s.from === node || s.to === node),
      );
      if (!next) continue;
      const which = next.to === node ? 2 : 1;
      const [nx, ny] = xyAt(cubic, control === 1 ? 0 : 6);
      const [ox, oy] = xyAt(own.cubic, control * 2);
      const [fx, fy] = xyAt(next.cubic, which * 2);
      const [px, py] = xyAt(cubic, control * 2);
      const along = Math.hypot(ox - nx, oy - ny) * Math.hypot(nx - fx, ny - fy);
      const smooth =
        ((ox - nx) * (nx - fx) + (oy - ny) * (ny - fy)) / along >= COS_OF_A_SMOOTH_NODE;
      const reach = Math.hypot(fx - nx, fy - ny) / Math.hypot(px - nx, py - ny);
      if (smooth && Number.isFinite(reach)) {
        const turned = [...(changes.get(next.command) ?? next.cubic.slice(2))];
        turned[which * 2 - 2] = nx - (px - nx) * reach;
        turned[which * 2 - 1] = ny - (py - ny) * reach;
        changes.set(next.command, turned);
      }
    }
    return write(changes);
  };
  const endOf = ({ cubic }: Segment): Loose => ["M", cubic[6] as number, cubic[7] as number];
  const rewrite = (next: readonly Loose[]): ShapeProps => ({
    d: relativePathData(next as Writable[]),
  });
  return {
    spots,
    ...(Object.keys(moveTos).length === 1 && {
      addRemove: {
        closed: commands.at(-1)?.[0] === "Z",
        remove(node: number) {
          const before = segments.find((s) => s.to === node);
          const after = segments.find((s) => s.from === node);
          if (!before || !after) {
            return rewrite(
              after
                ? [endOf(after), ...list.slice(after.command + 1)]
                : list.toSpliced((before as Segment).command, 1),
            );
          }
          const wraps = before.command > after.command;
          const closed = wraps || closes(after.command);
          const joined: Loose[] = [
            ...(before.curved || after.curved
              ? [["C", ...joinCubics(before.cubic, after.cubic)] as Loose]
              : closed
                ? []
                : [["L", ...after.cubic.slice(6)] as Loose]),
            ...(closed ? [["Z"] as Loose] : []),
          ];
          return rewrite(
            wraps
              ? [endOf(after), ...list.slice(after.command + 1, before.command), ...joined]
              : list.toSpliced(before.command, 2, ...joined),
          );
        },
        add(segment: number, t: number) {
          const { command, cubic, curved } = segments[segment] as Segment;
          const [left, right] = split(cubic, t);
          const part = (half: number[]): Loose =>
            curved ? ["C", ...half.slice(2)] : ["L", ...half.slice(6)];
          return rewrite(
            list.toSpliced(command, 1, part(left), closes(command) ? ["Z"] : part(right)),
          );
        },
      },
    }),
    curve: {
      segments,
      moveControls,
      bend(index, t) {
        const at = bendAt(t);
        const k = 1 / (3 * at * (1 - at) * ((1 - at) ** 2 + at ** 2));
        return (dx, dy) =>
          moveControls(index, [dx * (1 - at) * k, dy * (1 - at) * k, dx * at * k, dy * at * k]);
      },
    },
    move(handle, dx, dy) {
      const changes = new Map<number, number[]>();
      const moveTo = moveTos[handle];
      if (moveTo !== undefined) {
        changes.set(
          moveTo,
          (commands[moveTo] as Command).slice(1).map((n, i) => (n as number) + (i ? dy : dx)),
        );
      }
      for (const index of aroundIn(segments, handle)) {
        const { command, from, to, cubic, curved } = segments[index] as Segment;
        if (closes(command)) continue;
        const moved = cubic.map(
          (n, i) => n + (i > 1 && (i < 4 ? from : to) === handle ? (i % 2 ? dy : dx) : 0),
        );
        changes.set(command, moved.slice(curved ? 2 : 6));
      }
      return write(changes);
    },
  };
}

function pathHandles(shape: PathShape, unitsPerCssPx: number): Handles | null {
  const { commands } = parsePathData(shape.d);
  const letters = commands.map(([letter]) => letter).join("");
  const rect = letters === "MLLLZ" && boxOfFourCorners(commands);
  const boxShape: BoxShape | null | false = rect
    ? { box: rect, write: rectData }
    : /A/.test(letters) && boxOfArcs(commands, letters);
  if (boxShape) {
    return boxHandles(boxShape.box, shape.transform ?? IDENTITY, unitsPerCssPx, boxShape);
  }
  return /[^MLCQZ]/.test(letters) ? null : curvePathHandles(commands);
}

interface Chosen {
  id: ShapeId;
  nodes: number;
  node: number;
  segments: readonly number[];
}

interface Control {
  segment: number;
  control: 1 | 2;
  at: XY;
  node: XY;
}

function controlsOf(curve: Curve, matrix: Matrix, segments: readonly number[]): Control[] {
  return segments.flatMap((segment) => {
    const { cubic, curved } = curve.segments[segment] as Segment;
    const world = cubicIn(matrix, cubic);
    return curved
      ? ([1, 2] as const).map((control) => ({
          segment,
          control,
          at: xyAt(world, control * 2),
          node: xyAt(world, control * 6 - 6),
        }))
      : [];
  });
}

function nearestSegment(
  curve: Curve,
  matrix: Matrix,
  segments: Iterable<number>,
  x: number,
  y: number,
): { segment: number; t: number; away: number } {
  let nearest = { segment: -1, t: 0, away: Number.POSITIVE_INFINITY };
  for (const segment of segments) {
    const world = cubicIn(matrix, (curve.segments[segment] as Segment).cubic);
    for (let i = 0; i < world.length - 2; i += 6) {
      const piece = world.slice(i, i + 8);
      const t = nearestT(piece, x, y);
      const [px, py] = pointAt(piece, t);
      const away = Math.hypot(px - x, py - y);
      if (away < nearest.away) nearest = { segment, t: i / 6 + t, away };
    }
  }
  return nearest;
}

export function handlesOf(shape: Shape, unitsPerCssPx: number): Handles | null {
  const collapsedByItsTransform = !invert(shape.transform ?? IDENTITY);
  if (collapsedByItsTransform || shape.type !== "path" || shape.text || shape.image) return null;
  return pathHandles(shape, unitsPerCssPx);
}

export function editTool(options: EditToolOptions = {}): Tool {
  checkOptionalNumberOrFunction("editTool", "tolerance", options.tolerance, false);
  checkOptionalColor("editTool", "color", options.color);
  const textLabel = textFieldLabel("editTool", options.textLabel, "textLabel");
  // The numbers come first in this scope: the minifier writes them where they are used
  const HANDLE_RADIUS_CSS_PX = 5;
  const EDGE_HANDLE_RADIUS_CSS_PX = 4;
  const RADIUS_HANDLE_CSS_PX = 6;
  const HANDLE_LINE_WIDTH_CSS_PX = 1.5;
  const CONTROL_RADIUS_CSS_PX = 3.5;
  const SEGMENT_LINE_WIDTH_CSS_PX = 2;
  const GRAB_RANGE_CSS_PX = 12;
  const GRAB_RANGE_TOUCH_CSS_PX = 22;
  const SHAPE_MOVES_AFTER_CSS_PX = 4;
  const TOUCH_MOVES_AFTER_CSS_PX = 8;
  const DOUBLE_PRESS_WITHIN_MS = 350;
  const DOUBLE_PRESS_WITHIN_CSS_PX = 12;
  const DOUBLE_PRESS_OF_A_FINGER_WITHIN_CSS_PX = 24;
  const FEWEST_POINTS_OF_AN_OPEN_LINE = 2;
  const FEWEST_POINTS_OF_A_CLOSED_SHAPE = 3;
  const SAME_DISTANCE_WITHIN = 1e-6;
  const color = options.color ?? DEFAULT_SELECTION_COLOR;
  let pressBefore: PointerSample | undefined;
  let selectedAtThePressBefore: ShapeId | undefined;
  let pickedAtThePressBefore: ShapeId | undefined;
  let field: TextField | null = null;
  let chosen: Chosen | undefined;
  const chosenOf = (shape: Shape | undefined, handles: Handles | null): Chosen | undefined => {
    const nodes = handles?.curve ? handles.spots.length / 2 : -1;
    if (chosen?.id !== shape?.id || chosen?.nodes !== nodes) chosen = undefined;
    return chosen;
  };
  return defineTool(
    (press, env) => {
      if (field) {
        field.end();
        pressBefore = undefined;
        return null;
      }
      const { store, hit, setDraft } = env;
      const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
      const touch = press.pointerType === "touch";
      const scene = store.getScene();
      const tolerance =
        typeof options.tolerance === "function"
          ? options.tolerance(press.event)
          : (options.tolerance ?? 4);

      const writeAsOneUndoStep = (pressed: Shape, props: ShapeProps, afterWriting?: () => void) => {
        if (!asPressed(env, pressed)) return;
        const step = store.beginStep();
        store.apply({ op: "update", id: pressed.id, props });
        step.commit();
        pressBefore = undefined;
        afterWriting?.();
      };

      const dragThatWritesOnceOnRelease = (
        pressed: Shape,
        startsAfterMovingBy: number,
        propsWhenPointerMovedBy: (dx: number, dy: number) => ShapeProps,
        afterWriting?: () => void,
        whenPressedAndReleasedInPlace?: () => void,
      ): Drag => {
        let started = false;
        const patchAt = (pointer: { x: number; y: number }) => {
          const dx = pointer.x - press.x;
          const dy = pointer.y - press.y;
          started ||= Math.hypot(dx, dy) > startsAfterMovingBy;
          const backAtThePress = !dx && !dy;
          return started && !backAtThePress
            ? ({ op: "update", id: pressed.id, props: propsWhenPointerMovedBy(dx, dy) } as const)
            : null;
        };
        return {
          move(samples) {
            const patch = patchAt(samples.at(-1) ?? press);
            setDraft(patch ? [patch] : []);
          },
          end(sample) {
            setDraft([]);
            const patch = patchAt(sample);
            if (patch) writeAsOneUndoStep(pressed, patch.props, afterWriting);
            else if (!started) whenPressedAndReleasedInPlace?.();
          },
          cancel() {
            setDraft([]);
          },
        };
      };

      const selected = selectedIn(scene, env);
      const handles = selected && handlesOf(selected, unitsPerCssPx);
      const curve = handles?.curve;
      const chosenNow = chosenOf(selected, handles ?? null);
      const choose = (node: number, segments: readonly number[], nodes?: number): void => {
        if (!selected || !handles) return;
        chosen = { id: selected.id, nodes: nodes ?? handles.spots.length / 2, node, segments };
        env.redraw?.();
      };
      const nearThePressBefore =
        !!pressBefore &&
        press.event.timeStamp - pressBefore.event.timeStamp <= DOUBLE_PRESS_WITHIN_MS &&
        Math.hypot(press.x - pressBefore.x, press.y - pressBefore.y) <=
          (touch ? DOUBLE_PRESS_OF_A_FINGER_WITHIN_CSS_PX : DOUBLE_PRESS_WITHIN_CSS_PX) *
            unitsPerCssPx;
      const secondPressOfADouble = nearThePressBefore && selectedAtThePressBefore === selected?.id;
      const pickedBefore = nearThePressBefore ? pickedAtThePressBefore : undefined;
      pressBefore = press;
      selectedAtThePressBefore = selected?.id;
      pickedAtThePressBefore = undefined;
      const matrix = selected?.transform ?? IDENTITY;
      if (handles) {
        const inverse = invert(matrix) ?? IDENTITY;
        const [a, b, c, d] = inverse;
        const at = handles.spots;
        const range = (touch ? GRAB_RANGE_TOUCH_CSS_PX : GRAB_RANGE_CSS_PX) * unitsPerCssPx;
        const candidates: [XY, number, Pull][] = [
          ...(curve && chosenNow ? controlsOf(curve, matrix, chosenNow.segments) : []).map(
            ({ segment, control, at: where }): [XY, number, Pull] => [
              where,
              -1,
              (dx, dy) =>
                (curve as Required<Curve>).moveControls(
                  segment,
                  control === 1 ? [dx, dy, 0, 0] : [0, 0, dx, dy],
                ),
            ],
          ),
          ...Array.from({ length: at.length / 2 }, (_, i): [XY, number, Pull] => [
            applyToPoint(matrix, at[i * 2] as number, at[i * 2 + 1] as number),
            i,
            (dx, dy) => handles.move(i, dx, dy),
          ]),
        ];
        let nearest = range;
        let grab: [XY, number, Pull] | undefined;
        for (const candidate of candidates) {
          const distance = Math.hypot(candidate[0][0] - press.x, candidate[0][1] - press.y);
          if (distance <= nearest && (!grab || distance < nearest - SAME_DISTANCE_WITHIN)) {
            nearest = distance;
            grab = candidate;
          }
        }
        const grabbed = grab?.[1] ?? -1;
        const points = handles.addRemove;
        if (secondPressOfADouble && points) {
          const count = at.length / 2;
          const { closed } = points;
          const outlineOnly = {
            ...selected,
            style: { ...selected.style, strokeStyle: "#000", fillStyle: undefined },
          };
          let props: ShapeProps | null = null;
          let afterAdding: (() => void) | undefined;
          if (grabbed >= 0) {
            const fewest = closed ? FEWEST_POINTS_OF_A_CLOSED_SHAPE : FEWEST_POINTS_OF_AN_OPEN_LINE;
            if (count > fewest) props = points.remove(grabbed);
          } else if (curve) {
            const near = nearestSegment(curve, matrix, curve.segments.keys(), press.x, press.y);
            if (near.away <= range && hit.test(outlineOnly, press.x, press.y, tolerance)) {
              props = points.add(near.segment, near.t);
              afterAdding = () => {
                choose(
                  (curve.segments[near.segment] as Segment).to || count,
                  [near.segment, near.segment + 1],
                  count + 1,
                );
              };
            }
          }
          if (props) {
            const propsWithThePointAddedOrRemoved = props;
            return {
              end() {
                writeAsOneUndoStep(selected, propsWithThePointAddedOrRemoved, afterAdding);
              },
            };
          }
        }
        let pull = grab?.[2];
        if (curve && grabbed >= 0) choose(grabbed, aroundIn(curve.segments, grabbed));
        if (curve && chosenNow && !grab) {
          const bent = nearestSegment(curve, matrix, chosenNow.segments, press.x, press.y);
          if (bent.away <= range) pull = curve.bend(bent.segment, bent.t);
        }
        if (pull) {
          const pulled = pull;
          return dragThatWritesOnceOnRelease(
            selected,
            touch ? TOUCH_MOVES_AFTER_CSS_PX * unitsPerCssPx : 0,
            (dx, dy) => pulled(a * dx + c * dy, b * dx + d * dy),
          );
        }
      }

      const picked = hit.pick(scene, press.x, press.y, tolerance);
      env.select?.(picked ? [picked.id] : []);
      if (picked?.id !== selected?.id) chosen = undefined;
      if (!picked) return null;
      pickedAtThePressBefore = picked.id;
      const textShape = picked.type === "path" ? picked : undefined;
      const words = textShape?.text;
      if (textShape && words && picked.id === pickedBefore) {
        pressBefore = undefined;
        return {
          end() {
            field = openTextField(env, {
              text: words,
              fill: textShape.style.fillStyle ?? "#000",
              at: textShape.transform ?? IDENTITY,
              label: textLabel,
              shape: textShape,
              ended: () => {
                field = null;
              },
            });
          },
        };
      }
      const [a, b, c, d, e, f] = picked.transform ?? IDENTITY;
      return dragThatWritesOnceOnRelease(
        picked,
        (touch ? TOUCH_MOVES_AFTER_CSS_PX : SHAPE_MOVES_AFTER_CSS_PX) * unitsPerCssPx,
        (dx, dy) => ({ transform: [a, b, c, d, e + dx, f + dy] }),
        undefined,
        () => {
          if (curve && picked.id === selected?.id) {
            choose(-1, [
              nearestSegment(curve, matrix, curve.segments.keys(), press.x, press.y).segment,
            ]);
          }
        },
      );
    },
    resizesWithTwoFingers({
      finish() {
        return field?.end() ?? false;
      },
      overlay(ctx, scene, env) {
        field?.place();
        const framed = strokeFrameAroundSelection(ctx, scene, env, color);
        const shape = framed?.shapes.length === 1 ? framed.shapes[0] : undefined;
        const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
        const handles = shape && handlesOf(shape, unitsPerCssPx);
        if (!handles) return;
        const matrix = shape.transform ?? IDENTITY;
        const at = handles.spots;
        const { curve } = handles;
        const chosenNow = chosenOf(shape, handles);
        const controls = curve && chosenNow ? controlsOf(curve, matrix, chosenNow.segments) : [];
        ctx.strokeStyle = color;
        if (curve && chosenNow) {
          ctx.lineWidth = SEGMENT_LINE_WIDTH_CSS_PX * unitsPerCssPx;
          ctx.beginPath();
          for (const segment of chosenNow.segments) {
            const [x0, y0, ...rest] = cubicIn(matrix, (curve.segments[segment] as Segment).cubic);
            ctx.moveTo(x0 as number, y0 as number);
            for (let i = 0; i < rest.length; i += 6) {
              ctx.bezierCurveTo(
                ...(rest.slice(i, i + 6) as [number, number, number, number, number, number]),
              );
            }
          }
          ctx.stroke();
          ctx.lineWidth = unitsPerCssPx;
          ctx.beginPath();
          for (const { at: control, node } of controls) {
            ctx.moveTo(...node);
            ctx.lineTo(...control);
          }
          ctx.stroke();
        }
        ctx.lineWidth = HANDLE_LINE_WIDTH_CSS_PX * unitsPerCssPx;
        for (let i = 0; i < at.length; i += 2) {
          const [x, y] = applyToPoint(matrix, at[i] as number, at[i + 1] as number);
          ctx.fillStyle = i / 2 === chosenNow?.node ? color : "#fff";
          ctx.beginPath();
          if (i / 2 === handles.radiusAt) {
            const tip = RADIUS_HANDLE_CSS_PX * unitsPerCssPx;
            ctx.moveTo(x, y - tip);
            ctx.lineTo(x + tip, y);
            ctx.lineTo(x, y + tip);
            ctx.lineTo(x - tip, y);
            ctx.closePath();
          } else {
            ctx.arc(
              x,
              y,
              (i / 2 >= (handles.edgeFrom ?? Number.POSITIVE_INFINITY)
                ? EDGE_HANDLE_RADIUS_CSS_PX
                : HANDLE_RADIUS_CSS_PX) * unitsPerCssPx,
              0,
              Math.PI * 2,
            );
          }
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = color;
        for (const { at: control } of controls) {
          ctx.beginPath();
          ctx.arc(...control, CONTROL_RADIUS_CSS_PX * unitsPerCssPx, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    }),
  );
}
