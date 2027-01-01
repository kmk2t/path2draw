import { pathsOf } from "../core/groups.ts";
import { IDENTITY, isIdentity, type Matrix, multiply } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import { resolveStyle } from "../core/style.ts";
import type { Scene, Shape, ShapeFilter, ShapeMotion } from "../core/types.ts";
import { drawThrough, type PlacedStage } from "../filter/draw.ts";
import type { PlacedFilter } from "../filter/filters.ts";
import {
  canvasOf,
  createSurface,
  drawOrdered,
  drawShapes,
  isDestroyed,
  onWrite,
  playerInternals,
  type Surface,
  toolEnvOf,
} from "../pointer/internals.ts";
import type { Drawing, DrawingPlayer } from "../publicInterface.ts";
import { animatedSVGOf } from "./animated-svg.ts";
import { checkDrawing } from "./check-drawing.ts";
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

type Context = Parameters<typeof drawShapes>[0];
type Options = Parameters<typeof drawShapes>[2];

const alone = (shape: Shape): Pick<Scene, "shapes"> => ({ shapes: { [shape.id]: shape } });

/** What is done to neighboring shapes as one picture: `of` is the same for all of them. */
type Layer =
  | { readonly of: object; readonly opacity: number; readonly stages?: undefined }
  | { readonly of: object; readonly stages: readonly PlacedStage[] };

interface Placed {
  readonly shape: Shape;
  readonly matrix: Matrix;
  /** From the outermost in */
  readonly layers: readonly Layer[];
}

function drawPlaced(ctx: Context, { shape, matrix }: Placed, options: Options): void {
  if (isIdentity(matrix)) {
    drawShapes(ctx, alone(shape), options);
    return;
  }
  const { shadow, blur } = resolveStyle(shape.style);
  if (shadow || blur) {
    const transform = multiply(matrix, shape.transform ?? IDENTITY);
    drawShapes(ctx, alone({ ...shape, transform }), options);
    return;
  }
  const { view: _view, ...anywhere } = options ?? {};
  ctx.save();
  ctx.transform(...matrix);
  drawShapes(ctx, alone(shape), anywhere);
  ctx.restore();
}

const surfaces: Surface[] = [];

function drawAll(ctx: Context, all: readonly Placed[], options: Options, depth = 0): void {
  for (let i = 0; i < all.length; ) {
    const first = all[i] as Placed;
    const layer = first.layers[depth];
    let end = i + 1;
    if (!layer) drawPlaced(ctx, first, options);
    else {
      while (all[end]?.layers[depth]?.of === layer.of) end++;
      const together = all.slice(i, end);
      if (layer.stages) {
        // What is outside the view can come into it
        const { view: _view, ...anywhere } = options ?? {};
        const isFiltered = together.some((one) =>
          one.layers.slice(depth + 1).some(({ stages }) => stages),
        );
        drawThrough(
          ctx,
          layer.stages,
          (to) => drawAll(to, together, anywhere, depth + 1),
          isFiltered,
        );
      } else if (layer.opacity > 0) {
        drawFadedAsOne(ctx, together, layer.opacity, options, depth);
      }
    }
    i = end;
  }
}

function drawFadedAsOne(
  ctx: Context,
  placed: readonly Placed[],
  opacity: number,
  options: Options,
  depth: number,
): void {
  const box = boundsAt(
    placed.map((one) => {
      const filter = one.layers.slice(depth + 1).find(({ stages }) => stages);
      return { ...one, filtered: filter?.stages?.at(-1)?.box };
    }),
  );
  if (!box) return;
  const { a, d, e, f } = ctx.getTransform();
  const edge = 1;
  const left = Math.max(0, Math.floor(box.x * a + e) - edge);
  const top = Math.max(0, Math.floor(box.y * d + f) - edge);
  const width = Math.min(ctx.canvas.width, Math.ceil((box.x + box.width) * a + e) + edge) - left;
  const height = Math.min(ctx.canvas.height, Math.ceil((box.y + box.height) * d + f) + edge) - top;
  if (width <= 0 || height <= 0) return;
  surfaces[depth] ??= createSurface(1, 1);
  const layer = surfaces[depth] as Surface;
  layer.canvas.width = width;
  layer.canvas.height = height;
  layer.ctx.setTransform(a, 0, 0, d, e - left, f - top);
  drawAll(layer.ctx, placed, options, depth + 1);
  ctx.save();
  ctx.resetTransform();
  ctx.globalAlpha = opacity;
  ctx.drawImage(layer.canvas, left, top);
  ctx.restore();
}

/** Where a motion or a filter is in its time: `cycle` is the seconds after which everything starts again, or 0. */
type Clock = (of: ShapeMotion | ShapeFilter) => {
  readonly seconds: number;
  readonly cycle: number;
};

/** The shape as it is at a time, before `matrix`. The pen draws a part of it instead of a morph. */
function placeOf(
  shape: Shape,
  motions: Motions,
  clock: Clock,
  isDrawnByThePen = false,
): Pick<Placed, "shape" | "matrix"> {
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

function drawAt(
  ctx: Context,
  scene: Pick<Scene, "shapes">,
  /** From bottom to top */
  ordered: readonly Shape[],
  options: Options,
  motions: Motions,
  clock: Clock,
): void {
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
    return { ...placeOf(shape, motions, clock, drawn.has(shape.id)), layers };
  });
  const partOf = ({ id }: Shape) => {
    const byThePen = drawn.get(id);
    return byThePen && partAt(byThePen, clock(byThePen.motion).seconds);
  };
  drawAll(ctx, all, drawn.size ? { ...options, partOf } : options);
}

const NOTHING: Pick<Scene, "shapes"> = { shapes: {} };

/** The motions of a drawing that is edited: those that play once play again and again, together. */
function liveMotionsOf(drawing: Drawing, redrawn: () => boolean) {
  const REST_BEFORE_THE_NEXT_ROUND_SECONDS = 1;
  const A_SECOND_PRESS_COMES_WITHIN_MS = 400;
  const NONE: readonly string[] = [];
  const env = toolEnvOf(drawing);
  const withTheirMorphs = (ids: readonly string[]) =>
    heldInPlace(env?.store.getScene() ?? NOTHING, ids);
  const sceneNow = () => inPlace(env?.store.getScene() ?? NOTHING);
  const startedAt = performance.now();
  const secondsNow = () => (performance.now() - startedAt) / 1000;
  let shown = { scene: sceneNow(), seconds: 0 };
  let held = env?.selection?.() ?? NONE;
  let before = { held, seconds: 0, until: 0 };
  const heldNow = (): readonly string[] => {
    const selected = env?.selection?.() ?? NONE;
    if (selected !== held) {
      const until = performance.now() + A_SECOND_PRESS_COMES_WITHIN_MS;
      before = { held, seconds: shown.seconds, until };
      held = selected;
    }
    return held;
  };
  const motionsNow = (scene: Pick<Scene, "shapes">) =>
    motionsWithout(scene, withTheirMorphs(heldNow()));
  const clockAt =
    (scene: Pick<Scene, "shapes">, seconds: number): Clock =>
    ({ repeat = "once" }) => ({
      seconds:
        repeat === "once"
          ? seconds % (lengthOf(scene).seconds + REST_BEFORE_THE_NEXT_ROUND_SECONDS)
          : seconds,
      cycle: 0,
    });
  const now = (scene: Pick<Scene, "shapes">) => ({
    motions: motionsNow(scene),
    clock: clockAt(scene, secondsNow()),
  });

  const release = env?.showLive?.({
    begin(scene) {
      shown = { scene: inPlace(scene), seconds: secondsNow() };
    },
    draw(ctx, shapes, options) {
      const { scene, seconds } = shown;
      const motions = motionsNow(scene);
      if (!shapes.some((shape) => movesIn(shape, motions))) drawOrdered(ctx, shapes, options);
      else drawAt(ctx, scene, shapes, options, motions, clockAt(scene, seconds));
    },
    moves: (shape) => movesIn(shape, motionsNow(shown.scene)),
    seen(shape) {
      const scene = sceneNow();
      let motions = motionsNow(scene);
      let { seconds } = shown;
      // The first press of two stops the shape, and the second is meant for where it was
      if (!movesIn(shape, motions) && performance.now() < before.until) {
        motions = motionsWithout(scene, withTheirMorphs(before.held));
        seconds = before.seconds;
      }
      if (!movesIn(shape, motions)) return shape;
      const place = placeOf(shape, motions, clockAt(scene, seconds));
      if (isIdentity(place.matrix)) return place.shape;
      const transform = multiply(place.matrix, place.shape.transform ?? IDENTITY);
      return { ...place.shape, transform };
    },
  });

  let frame = 0;
  const isGoing = () => isMoving(motionsNow(sceneNow()));
  const next = (): void => {
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (isDestroyed(drawing) || !isGoing()) return;
      // A page can take the app away without destroying it
      const isShown = canvasOf(drawing)?.isConnected !== false;
      if (isShown && !redrawn()) drawing.redraw();
      next();
    });
  };
  const goOn = (): void => {
    if (!frame && isGoing()) next();
  };
  const stops = [drawing.onChange(goOn), onWrite(drawing, goOn)];
  goOn();
  return {
    now,
    stop() {
      cancelAnimationFrame(frame);
      for (const stop of stops) stop();
      release?.();
    },
  };
}

function playerOf(drawing: Drawing): DrawingPlayer {
  let startedAt = 0;
  let loop = false;
  let only: string | undefined;
  let frame = 0;
  let release: (() => void) | undefined;
  let live: ReturnType<typeof liveMotionsOf> | undefined;
  const listeners = new Set<() => void>();
  const tell = (): void => {
    for (const listener of [...listeners]) listener();
  };

  const sceneNow = () => inPlace(toolEnvOf(drawing)?.store.getScene() ?? NOTHING);
  const lengthNow = () =>
    only === undefined
      ? lengthOf(sceneNow())
      : {
          seconds: secondsOfOneRound(motionsOf(sceneNow(), only)),
          endless: false,
        };
  const secondsPlayed = () => (performance.now() - startedAt) / 1000;

  const draw: typeof drawShapes = (ctx, drawn, options) => {
    const scene = inPlace(drawn);
    const played = secondsPlayed();
    const cycle = loop ? lengthOf(scene).seconds : 0;
    const seconds = cycle ? played % cycle : played;
    const playing = motionsOf(scene, only);
    const others = only === undefined ? undefined : live?.now(scene);
    const ofOthers = new Set(others && timed(others.motions));
    const motions = others ? together(others.motions, playing) : playing;
    for (const motion of timed(playing)) ofOthers.delete(motion);
    drawAt(ctx, scene, sortedShapes(scene), options, motions, (motion) =>
      others && ofOthers.has(motion) ? others.clock(motion) : { seconds, cycle },
    );
  };

  const halt = (): boolean => {
    cancelAnimationFrame(frame);
    const played = !!release;
    release?.();
    release = undefined;
    return played;
  };

  const end = (): void => {
    if (halt()) tell();
  };

  const setLive = (goes: boolean): boolean => {
    if (goes === !!live || (goes && isDestroyed(drawing))) return false;
    live?.stop();
    live = goes ? liveMotionsOf(drawing, () => !!release) : undefined;
    return true;
  };

  const next = (): void => {
    frame = requestAnimationFrame(() => {
      const { seconds, endless } = lengthNow();
      const goesOn = endless || (loop ? seconds > 0 : secondsPlayed() < seconds);
      if (!goesOn || isDestroyed(drawing)) return end();
      drawing.redraw();
      next();
    });
  };

  const start = (again: boolean, id?: string): void => {
    const played = halt();
    loop = again;
    only = id;
    const { seconds, endless } = lengthNow();
    if (!isDestroyed(drawing) && (seconds || endless)) {
      startedAt = performance.now();
      release = toolEnvOf(drawing)?.playFrames?.(draw);
      if (release) next();
    }
    if (played || release) tell();
  };

  const player: DrawingPlayer = {
    play(options = {}) {
      if (options.loop !== undefined && typeof options.loop !== "boolean") {
        throw new TypeError("play: loop: pass true or false");
      }
      start(options.loop ?? false);
    },
    stop() {
      const wasLive = setLive(false);
      if (halt() || wasLive) tell();
    },
    get playing() {
      return !!release && !isDestroyed(drawing);
    },
    get duration() {
      return lengthOf(sceneNow()).seconds;
    },
  };
  playerInternals.set(player, {
    moves: (id) => isMoving(motionsOf(sceneNow(), id)),
    get previewing() {
      return player.playing && only !== undefined;
    },
    preview: (id) => start(false, id),
    end,
    get live() {
      return !!live;
    },
    set live(goes) {
      if (setLive(goes)) tell();
    },
    toSVG: (options) => animatedSVGOf(drawing, options),
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
  return player;
}

const players = new WeakMap<Drawing, DrawingPlayer>();

export function animate(drawing: Drawing): DrawingPlayer {
  checkDrawing("animate", drawing);
  let player = players.get(drawing);
  if (!player) {
    player = playerOf(drawing);
    players.set(drawing, player);
  }
  return player;
}
