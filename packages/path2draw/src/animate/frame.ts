import { pathsOf } from "../core/groups.ts";
import { IDENTITY, isIdentity, multiply } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import type { Scene, Shape, ShapeFilter, ShapeMotion } from "../core/types.ts";
import type { PlacedFilter } from "../filter/filters.ts";
import type { Leaf, Node } from "../filter/nodes.ts";
import type { PlacedStage } from "../filter/stages.ts";
import type { LiveMoment, MotionsOfDrawing, Playing } from "../pointer/internals.ts";
import { momentAt } from "./filter-time.ts";
import { placedFiltersOf } from "./filtered.ts";
import { morphedShape } from "./morph.ts";
import { heldInPlace, inPlace } from "./morph-pair.ts";
import {
  boundsAt,
  isMoving,
  isPainted,
  lengthOf,
  type Motions,
  type Moving,
  morphedAt,
  motionsOf,
  motionsWithout,
  movesIn,
  movingAround,
  poseAt,
  secondsOfOneRound,
  timed,
  together,
} from "./motion.ts";
import { drawnByThePen, partAt } from "./pen.ts";

type Shapes = Pick<Scene, "shapes">;

/** What is done to neighboring shapes as one picture: `of` is the same for all of them. */
type Layer =
  | { readonly of: object; readonly opacity: number; readonly stages?: undefined }
  | { readonly of: object; readonly stages: readonly PlacedStage[] };

interface Placed extends Leaf {
  /** From the outermost in */
  readonly layers: readonly Layer[];
}

/** The shapes, with those beside each other that have a layer together inside of it */
function nodesOf(all: readonly Placed[], depth = 0): Node[] {
  const nodes: Node[] = [];
  for (let i = 0; i < all.length; ) {
    const first = all[i] as Placed;
    const layer = first.layers[depth];
    let end = i + 1;
    if (!layer) nodes.push(first);
    else {
      while (all[end]?.layers[depth]?.of === layer.of) end++;
      const together = all.slice(i, end);
      const stagesInside = ({ layers }: Placed) =>
        layers.slice(depth + 1).find(({ stages }) => stages)?.stages;
      if (layer.stages) {
        const isTwice = together.some(stagesInside);
        nodes.push({ stages: layer.stages, isTwice, inside: nodesOf(together, depth + 1) });
      } else if (layer.opacity > 0) {
        const box = boundsAt(
          together.map((one) => ({ ...one, filtered: stagesInside(one)?.at(-1)?.box })),
        );
        if (box) {
          nodes.push({ opacity: layer.opacity, box, inside: nodesOf(together, depth + 1) });
        }
      }
    }
    i = end;
  }
  return nodes;
}

/** Where a motion or a filter is in its time: `cycle` is the seconds after which everything starts again, or 0. */
type Clock = (of: ShapeMotion | ShapeFilter) => {
  readonly seconds: number;
  readonly cycle: number;
};

/** The shape as it is at a time, before `matrix`. The pen draws a part of it instead of a morph. */
function placeOf(shape: Shape, motions: Motions, clock: Clock, isDrawnByThePen = false): Leaf {
  const own = motions.shapes.get(shape.id);
  let matrix = IDENTITY;
  for (const moving of [...movingAround(shape, motions), ...(own ? [own] : [])]) {
    matrix = multiply(matrix, poseAt(moving, clock(moving.motion).seconds).matrix);
  }
  const start = isDrawnByThePen ? undefined : own?.start;
  return {
    shape:
      own && start ? morphedShape(start, morphedAt(own.motion, clock(own.motion).seconds)) : shape,
    matrix,
  };
}

function nodesAt(
  scene: Pick<Scene, "shapes">,
  /** From bottom to top */
  ordered: readonly Shape[],
  motions: Motions,
  clock: Clock,
): Node[] {
  const drawn = drawnByThePen(scene, motions);
  const { filters } = motions;
  const placed = placedFiltersOf(scene);
  const all = ordered.filter(isPainted).map((shape): Placed => {
    const layers: Layer[] = [];
    const add = (moving: Moving | undefined, placedFilters: readonly PlacedFilter[] = []) => {
      if (moving) {
        const { opacity } = poseAt(moving, clock(moving.motion).seconds);
        if (opacity < 1) layers.push({ of: moving, opacity });
      }
      const stages = placedFilters.flatMap(({ filter, stagesAt, box }) => {
        const { seconds, cycle } = clock(filter);
        const moment = momentAt(filter, seconds, cycle);
        return ((moment && stagesAt(moment)) ?? []).map((stage) => ({ stage, box }));
      });
      if (stages.length) layers.push({ of: placedFilters, stages });
    };
    for (const path of pathsOf(shape)) {
      add(motions.groups.get(path), filters.groups.has(path) ? placed.groups.get(path) : []);
    }
    add(
      motions.shapes.get(shape.id),
      filters.shapes.has(shape.id) ? placed.shapes.get(shape.id) : [],
    );
    const byThePen = drawn.get(shape.id);
    const part = byThePen && partAt(byThePen, clock(byThePen.motion).seconds);
    return { ...placeOf(shape, motions, clock, !!byThePen), ...(part && { part }), layers };
  });
  return nodesOf(all);
}

const liveMotions = (scene: Shapes, held: readonly string[]): Motions =>
  motionsWithout(inPlace(scene), heldInPlace(scene, held));

/** Those that play once play again and again, together */
function liveClock(scene: Shapes, seconds: number): Clock {
  const REST_BEFORE_THE_NEXT_ROUND_SECONDS = 1;
  const round = lengthOf(scene).seconds + REST_BEFORE_THE_NEXT_ROUND_SECONDS;
  return ({ repeat = "once" }) => ({
    seconds: repeat === "once" ? seconds % round : seconds,
    cycle: 0,
  });
}

/** `motions` of a drawing that does not work them out itself. */
export function motionsIn(sceneNow: () => Shapes): Pick<MotionsOfDrawing, "times"> {
  return {
    times(only, held = []) {
      const scene = sceneNow();
      const played = inPlace(scene);
      const motions = only === undefined ? liveMotions(scene, held) : motionsOf(played, only);
      return {
        ...lengthOf(played),
        round: secondsOfOneRound(motions),
        isMoving: isMoving(motions),
      };
    },
  };
}

/** The shapes as they are while the drawing is played. `live`: what moves beside what is played */
export function frameOf(
  drawn: Shapes,
  { seconds: played, loop, only }: Playing,
  live?: LiveMoment,
): readonly Node[] {
  const scene = inPlace(drawn);
  const cycle = loop ? lengthOf(scene).seconds : 0;
  const seconds = cycle ? played % cycle : played;
  const playing = motionsOf(scene, only);
  const others = live && liveMotions(drawn, live.held);
  const ofOthers = new Set(others && timed(others));
  for (const motion of timed(playing)) ofOthers.delete(motion);
  const clockOfOthers = liveClock(scene, live?.seconds ?? 0);
  const motions = others ? together(others, playing) : playing;
  return nodesAt(scene, sortedShapes(scene), motions, (motion) =>
    ofOthers.has(motion) ? clockOfOthers(motion) : { seconds, cycle },
  );
}

/** These shapes, from the lowest, as they are while others are edited. Nothing when none of them moves */
export function liveFrameOf(
  scene: Shapes,
  ordered: readonly Shape[],
  { seconds, held }: LiveMoment,
): readonly Node[] | undefined {
  const motions = liveMotions(scene, held);
  if (!ordered.some((shape) => movesIn(shape, motions))) return undefined;
  const played = inPlace(scene);
  return nodesAt(played, ordered, motions, liveClock(played, seconds));
}

export const movesWith = (scene: Shapes, { held }: LiveMoment, shape: Shape): boolean =>
  movesIn(shape, liveMotions(scene, held));

/** The shape as it is seen in the first of these moments in which it moves */
export function seenIn(scene: Shapes, shape: Shape, moments: readonly LiveMoment[]): Shape {
  const moment = moments.find((one) => movesWith(scene, one, shape));
  if (!moment) return shape;
  const clock = liveClock(inPlace(scene), moment.seconds);
  const place = placeOf(shape, liveMotions(scene, moment.held), clock);
  if (isIdentity(place.matrix)) return place.shape;
  const transform = multiply(place.matrix, place.shape.transform ?? IDENTITY);
  return { ...place.shape, transform };
}
