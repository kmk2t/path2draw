import type { Bounds } from "../core/bounds.ts";
import { IDENTITY, isIdentity, type Matrix, multiply } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import { resolveStyle } from "../core/style.ts";
import type { Scene, Shape } from "../core/types.ts";
import { drawThrough, type PlacedStage } from "../filter/draw.ts";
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
  filtersOf,
  isPainted,
  lengthOf,
  type Moving,
  morphedAt,
  motionsOf,
  movingAround,
  poseAt,
  secondsOfOneRound,
} from "./motion.ts";
import { drawnByThePen, partAt } from "./pen.ts";

type Context = Parameters<typeof drawShapes>[0];
type Options = Parameters<typeof drawShapes>[2];

const alone = (shape: Shape): Pick<Scene, "shapes"> => ({ shapes: { [shape.id]: shape } });

interface Placed {
  /** The filters at this time; `filtered` is the box of the shape after them */
  readonly stages: readonly PlacedStage[];
  readonly filtered: Bounds | undefined;
  readonly shape: Shape;
  readonly matrix: Matrix;
  readonly fades: readonly { readonly of: Moving; readonly opacity: number }[];
}

function drawPlaced(ctx: Context, placed: Placed, options: Options): void {
  if (!placed.stages.length) {
    drawMoved(ctx, placed, options);
    return;
  }
  // What is outside the view can come into it
  const { view: _view, ...anywhere } = options ?? {};
  drawThrough(ctx, placed.stages, (layer) => drawMoved(layer, placed, anywhere));
}

function drawMoved(ctx: Context, { shape, matrix }: Placed, options: Options): void {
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

const layers: Surface[] = [];

function drawAll(ctx: Context, all: readonly Placed[], options: Options, depth = 0): void {
  for (let i = 0; i < all.length; ) {
    const first = all[i] as Placed;
    const fade = first.fades[depth];
    let end = i + 1;
    if (!fade) drawPlaced(ctx, first, options);
    else {
      while (all[end]?.fades[depth]?.of === fade.of) end++;
      if (fade.opacity > 0) {
        drawFadedAsOne(ctx, all.slice(i, end), fade.opacity, options, depth);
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
  const box = boundsAt(placed);
  if (!box) return;
  const { a, d, e, f } = ctx.getTransform();
  const edge = 1;
  const left = Math.max(0, Math.floor(box.x * a + e) - edge);
  const top = Math.max(0, Math.floor(box.y * d + f) - edge);
  const width = Math.min(ctx.canvas.width, Math.ceil((box.x + box.width) * a + e) + edge) - left;
  const height = Math.min(ctx.canvas.height, Math.ceil((box.y + box.height) * d + f) + edge) - top;
  if (width <= 0 || height <= 0) return;
  layers[depth] ??= createSurface(1, 1);
  const layer = layers[depth] as Surface;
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
  const filters = placedFiltersOf(scene);
  const placed = sortedShapes(scene)
    .filter(isPainted)
    .map((shape): Placed => {
      const own = motions.shapes.get(shape.id);
      const poses = [...movingAround(shape, motions), ...(own ? [own] : [])].map((moving) => ({
        of: moving,
        ...poseAt(moving, seconds),
      }));
      const morphs = own?.end && !drawn.has(shape.id);
      const ofShape = (only === undefined || only === shape.id) && filters.get(shape.id);
      const stages = (ofShape || []).flatMap(({ filter, stagesAt, box }) => {
        const moment = momentAt(filter, seconds, cycle);
        return ((moment && stagesAt(moment)) ?? []).map((stage) => ({ stage, box }));
      });
      return {
        stages,
        filtered: stages.at(-1)?.box,
        shape: morphs ? morphedShape(shape, morphedAt(own.motion, seconds)) : shape,
        matrix: poses.reduce((matrix, pose) => multiply(matrix, pose.matrix), IDENTITY),
        fades: poses.filter(({ opacity }) => opacity < 1),
      };
    });
  const partOf = ({ id }: Shape) => {
    const byThePen = drawn.get(id);
    return byThePen && partAt(byThePen, seconds);
  };
  drawAll(ctx, placed, drawn.size ? { ...options, partOf } : options);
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
  const filtersOfShape = (id: string) => {
    const { shapes } = sceneNow();
    return Object.hasOwn(shapes, id) ? filtersOf(shapes[id] as Shape) : [];
  };
  const lengthNow = () =>
    only === undefined
      ? lengthOf(sceneNow())
      : {
          seconds: secondsOfOneRound(motionsOf(sceneNow(), only), filtersOfShape(only)),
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
    moves(id) {
      const { shapes, groups } = motionsOf(sceneNow(), id);
      const filtered =
        id === undefined ? placedFiltersOf(sceneNow()).size : filtersOfShape(id).length;
      return shapes.size + groups.size + filtered > 0;
    },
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
