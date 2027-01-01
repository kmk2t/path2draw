import { pathsOf } from "../core/groups.ts";
import { IDENTITY, isIdentity, type Matrix, multiply } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import { resolveStyle } from "../core/style.ts";
import type { Scene, Shape } from "../core/types.ts";
import { drawThrough, type PlacedStage } from "../filter/draw.ts";
import type { PlacedFilter } from "../filter/filters.ts";
import {
  createSurface,
  drawShapes,
  isDestroyed,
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
import {
  boundsAt,
  isMoving,
  isPainted,
  lengthOf,
  type Moving,
  morphedAt,
  motionsOf,
  poseAt,
  secondsOfOneRound,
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

export function drawAt(
  seconds: number,
  ctx: Context,
  scene: Pick<Scene, "shapes">,
  options: Options,
  only?: string,
  /** The seconds after which everything starts again */
  cycle = 0,
) {
  const motions = motionsOf(scene, only);
  const drawn = drawnByThePen(scene, motions);
  const { filters } = motions;
  const placed = placedFiltersOf(scene);
  const all = sortedShapes(scene)
    .filter(isPainted)
    .map((shape): Placed => {
      const own = motions.shapes.get(shape.id);
      const morphs = own?.end && !drawn.has(shape.id);
      let matrix = IDENTITY;
      const layers: Layer[] = [];
      const add = (moving: Moving | undefined, placedFilters: readonly PlacedFilter[] = []) => {
        if (moving) {
          const pose = poseAt(moving, seconds);
          matrix = multiply(matrix, pose.matrix);
          if (pose.opacity < 1) layers.push({ of: moving, opacity: pose.opacity });
        }
        const stages = placedFilters.flatMap(({ filter, stagesAt, box }) => {
          const moment = momentAt(filter, seconds, cycle);
          return ((moment && stagesAt(moment)) ?? []).map((stage) => ({ stage, box }));
        });
        if (stages.length) layers.push({ of: placedFilters, stages });
      };
      for (const path of pathsOf(shape)) {
        add(motions.groups.get(path), filters.groups.has(path) ? placed.groups.get(path) : []);
      }
      add(own, filters.shapes.has(shape.id) ? placed.shapes.get(shape.id) : []);
      return {
        shape: morphs ? morphedShape(shape, morphedAt(own.motion, seconds)) : shape,
        matrix,
        layers,
      };
    });
  const partOf = ({ id }: Shape) => {
    const byThePen = drawn.get(id);
    return byThePen && partAt(byThePen, seconds);
  };
  drawAll(ctx, all, drawn.size ? { ...options, partOf } : options);
}

const NOTHING: Pick<Scene, "shapes"> = { shapes: {} };

function playerOf(drawing: Drawing): DrawingPlayer {
  let startedAt = 0;
  let loop = false;
  let only: string | undefined;
  let frame = 0;
  let release: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const tell = (): void => {
    for (const listener of [...listeners]) listener();
  };

  const sceneNow = () => toolEnvOf(drawing)?.store.getScene() ?? NOTHING;
  const lengthNow = () =>
    only === undefined
      ? lengthOf(sceneNow())
      : {
          seconds: secondsOfOneRound(motionsOf(sceneNow(), only)),
          endless: false,
        };
  const secondsPlayed = () => (performance.now() - startedAt) / 1000;

  const draw: typeof drawShapes = (ctx, scene, options) => {
    const seconds = secondsPlayed();
    const whole = loop ? lengthOf(scene).seconds : 0;
    drawAt(whole ? seconds % whole : seconds, ctx, scene, options, only, whole);
  };

  const halt = (): boolean => {
    cancelAnimationFrame(frame);
    const played = !!release;
    release?.();
    release = undefined;
    return played;
  };

  const stop = (): void => {
    if (halt()) tell();
  };

  const next = (): void => {
    frame = requestAnimationFrame(() => {
      const { seconds, endless } = lengthNow();
      const goesOn = endless || (loop ? seconds > 0 : secondsPlayed() < seconds);
      if (!goesOn || isDestroyed(drawing)) return stop();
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
    stop,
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
