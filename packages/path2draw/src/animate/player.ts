import { boundsWithEffects } from "../core/drawn-bounds.ts";
import { IDENTITY, multiply } from "../core/matrix.ts";
import { sortedShapes } from "../core/patch.ts";
import type { Scene, Shape } from "../core/types.ts";
import {
  canvasOf,
  createSurface,
  drawShapes,
  isDestroyed,
  type Surface,
  toolEnvOf,
} from "../pointer/internals.ts";
import type { Drawing, DrawingPlayer } from "../publicInterface.ts";
import { lengthOf, movingOf, poseAt } from "./motion.ts";

type Context = Parameters<typeof drawShapes>[0];
type Options = Parameters<typeof drawShapes>[2];

const alone = (shape: Shape): Pick<Scene, "shapes"> => ({ shapes: { [shape.id]: shape } });

let layer: Surface | undefined;

function drawFadedAsOne(ctx: Context, shape: Shape, opacity: number, options: Options): void {
  const box = boundsWithEffects(shape);
  if (!box) return;
  const { a, d, e, f } = ctx.getTransform();
  const edge = 1;
  const left = Math.max(0, Math.floor(box.x * a + e) - edge);
  const top = Math.max(0, Math.floor(box.y * d + f) - edge);
  const width = Math.min(ctx.canvas.width, Math.ceil((box.x + box.width) * a + e) + edge) - left;
  const height = Math.min(ctx.canvas.height, Math.ceil((box.y + box.height) * d + f) + edge) - top;
  if (width <= 0 || height <= 0) return;
  layer ??= createSurface(1, 1);
  layer.canvas.width = width;
  layer.canvas.height = height;
  layer.ctx.setTransform(a, 0, 0, d, e - left, f - top);
  drawShapes(layer.ctx, alone(shape), options);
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
) {
  for (const shape of sortedShapes(scene)) {
    const moving = movingOf(shape);
    if (!moving) {
      drawShapes(ctx, alone(shape), options);
      continue;
    }
    const { matrix, opacity } = poseAt(moving, seconds);
    if (opacity <= 0) continue;
    if (opacity < 1) drawFadedAsOne(ctx, shape, opacity, options);
    else {
      const transform = multiply(matrix, shape.transform ?? IDENTITY);
      drawShapes(ctx, alone({ ...shape, transform }), options);
    }
  }
}

export function checkDrawing(owner: string, drawing: Drawing): void {
  const isDrawing = typeof drawing === "object" && drawing !== null && canvasOf(drawing);
  if (!isDrawing) throw new TypeError(`${owner}: pass a drawing of draw(), or app.drawing`);
}

const NOTHING: Pick<Scene, "shapes"> = { shapes: {} };

function playerOf(drawing: Drawing): DrawingPlayer {
  let startedAt = 0;
  let loop = false;
  let frame = 0;
  let release: (() => void) | undefined;

  const length = () => lengthOf(toolEnvOf(drawing)?.store.getScene() ?? NOTHING);
  const secondsPlayed = () => (performance.now() - startedAt) / 1000;

  const draw: typeof drawShapes = (ctx, scene, options) => {
    const seconds = secondsPlayed();
    const whole = loop ? lengthOf(scene).seconds : 0;
    drawAt(whole ? seconds % whole : seconds, ctx, scene, options);
  };

  const stop = (): void => {
    cancelAnimationFrame(frame);
    release?.();
    release = undefined;
  };

  const next = (): void => {
    frame = requestAnimationFrame(() => {
      const { seconds, endless } = length();
      const goesOn = endless || (loop ? seconds > 0 : secondsPlayed() < seconds);
      if (!goesOn || isDestroyed(drawing)) return stop();
      drawing.redraw();
      next();
    });
  };

  return {
    play(options = {}) {
      if (options.loop !== undefined && typeof options.loop !== "boolean") {
        throw new TypeError("play: loop: pass true or false");
      }
      stop();
      const { seconds, endless } = length();
      if (isDestroyed(drawing) || !(seconds || endless)) return;
      loop = options.loop ?? false;
      startedAt = performance.now();
      release = toolEnvOf(drawing)?.playFrames?.(draw);
      if (release) next();
    },
    stop,
    get playing() {
      return !!release && !isDestroyed(drawing);
    },
    get duration() {
      return length().seconds;
    },
  };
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
