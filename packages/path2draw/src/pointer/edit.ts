import { applyToPoint, IDENTITY, invert, type Matrix } from "../core/matrix.ts";
import type { Shape, ShapeId, ShapeProps } from "../core/types.ts";
import type { EditToolOptions } from "../publicInterface.ts";
import { useEdit } from "../wasm/use-edit.ts";
import {
  DEFAULT_SELECTION_COLOR,
  resizesWithTwoFingers,
  selectedIn,
  shapeIn,
  strokeFrameAroundSelection,
  writeAsStep,
} from "./frame.ts";
import { touchableFor } from "./hit.ts";
import type { Curve, Handles, PathMaker, Pull, Segment } from "./points.ts";
import { openWordsOf, type TextField, textFieldLabel } from "./text-field.ts";
import {
  checkOptionalColor,
  checkOptionalNumberOrFunction,
  defineTool,
  type Tool,
  type ToolFunction,
} from "./tool.ts";
import { type Drag, isSecondPress, movesAfter, type PointerSample } from "./track.ts";

export type { EditToolOptions };

type XY = readonly [number, number];

const xyAt = (list: readonly number[], i: number): XY => [list[i] as number, list[i + 1] as number];
const cubicIn = (matrix: Matrix, cubic: readonly number[]): number[] =>
  cubic.flatMap((n, i) => (i % 2 ? [] : applyToPoint(matrix, n, cubic[i + 1] as number)));

const aroundIn = (segments: readonly Segment[], node: number): number[] =>
  segments.flatMap((s, i) => (s.from === node || s.to === node ? [i] : []));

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
  paths: PathMaker,
  curve: Curve,
  matrix: Matrix,
  segments: Iterable<number>,
  x: number,
  y: number,
): { segment: number; t: number; away: number } {
  const among = [...segments];
  const worlds = among.map((i) => cubicIn(matrix, (curve.segments[i] as Segment).cubic));
  const { at, t, away } = paths.nearest(worlds, x, y);
  return { segment: among[at] ?? -1, t, away };
}

export function editTool(options: EditToolOptions = {}, pressBesideTheShape?: ToolFunction): Tool {
  checkOptionalNumberOrFunction("editTool", "tolerance", options.tolerance, false);
  checkOptionalColor("editTool", "color", options.color);
  const textLabel = textFieldLabel("editTool", options.textLabel, "textLabel");
  useEdit();
  // The numbers come first in this scope: the minifier writes them where they are used
  const HANDLE_RADIUS_CSS_PX = 5;
  const EDGE_HANDLE_RADIUS_CSS_PX = 4;
  const RADIUS_HANDLE_CSS_PX = 6;
  const HANDLE_LINE_WIDTH_CSS_PX = 1.5;
  const CONTROL_RADIUS_CSS_PX = 3.5;
  const SEGMENT_LINE_WIDTH_CSS_PX = 2;
  const GRAB_RANGE_CSS_PX = 12;
  const GRAB_RANGE_TOUCH_CSS_PX = 22;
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
        // What someone else changed, hid, locked or froze meanwhile keeps what they wrote
        const now = shapeIn(store.getScene(), pressed.id);
        if (now !== pressed || !touchableFor(env, pressed)) return;
        writeAsStep(store, [{ op: "update", id: pressed.id, props }]);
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
      const handles = selected && env.paths.handlesOf(selected, unitsPerCssPx);
      const curve = handles?.curve;
      const chosenNow = chosenOf(selected, handles ?? null);
      const choose = (node: number, segments: readonly number[], nodes?: number): void => {
        if (!selected || !handles) return;
        chosen = { id: selected.id, nodes: nodes ?? handles.spots.length / 2, node, segments };
        env.redraw?.();
      };
      const nearThePressBefore = isSecondPress(pressBefore, press, unitsPerCssPx);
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
            const near = nearestSegment(
              env.paths,
              curve,
              matrix,
              curve.segments.keys(),
              press.x,
              press.y,
            );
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
          const bent = nearestSegment(
            env.paths,
            curve,
            matrix,
            chosenNow.segments,
            press.x,
            press.y,
          );
          if (bent.away <= range) pull = curve.bend(bent.segment, bent.t);
        }
        if (pull) {
          const pulled = pull;
          return dragThatWritesOnceOnRelease(
            selected,
            touch ? movesAfter(press, unitsPerCssPx) : 0,
            (dx, dy) => pulled(a * dx + c * dy, b * dx + d * dy),
          );
        }
      }

      const picked = hit.pick(press.x, press.y, tolerance);
      const besideTheShape = picked?.id !== selected?.id;
      if (besideTheShape) {
        if (pressBesideTheShape) return pressBesideTheShape(press, env);
        chosen = undefined;
      }
      env.select?.(picked ? [picked.id] : []);
      if (!picked) return null;
      pickedAtThePressBefore = picked.id;
      if (picked.id === pickedBefore && picked.type === "path" && picked.text) {
        pressBefore = undefined;
        return {
          end() {
            field = openWordsOf(env, picked, textLabel, () => {
              field = null;
            });
          },
        };
      }
      const [a, b, c, d, e, f] = picked.transform ?? IDENTITY;
      return dragThatWritesOnceOnRelease(
        picked,
        movesAfter(press, unitsPerCssPx),
        (dx, dy) => ({ transform: [a, b, c, d, e + dx, f + dy] }),
        undefined,
        () => {
          if (curve && !besideTheShape) {
            choose(-1, [
              nearestSegment(env.paths, curve, matrix, curve.segments.keys(), press.x, press.y)
                .segment,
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
        const shape = selectedIn(scene(), env);
        const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
        const handles = shape && env.paths.handlesOf(shape, unitsPerCssPx);
        if (!pressBesideTheShape || !handles?.curve) {
          strokeFrameAroundSelection(ctx, env, color);
        }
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
