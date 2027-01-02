import type { Scene } from "../core/types.ts";
import {
  canvasOf,
  type DrawFrame,
  drawOrdered,
  isDestroyed,
  onWrite,
  playerInternals,
  toolEnvOf,
} from "../pointer/internals.ts";
import type { Drawing, DrawingPlayer } from "../publicInterface.ts";
import { animatedSVGOf } from "./animated-svg.ts";
import { checkDrawing } from "./check-drawing.ts";
import { frameOf, liveFrameOf, motionsIn, movesWith, seenIn } from "./frame.ts";
import { paintNodes } from "./paint-nodes.ts";

const NOTHING: Pick<Scene, "shapes"> = { shapes: {} };

const sceneOf = (drawing: Drawing) => toolEnvOf(drawing)?.store.getScene() ?? NOTHING;

const timesOf = (drawing: Drawing, only?: string, held?: readonly string[]) =>
  (toolEnvOf(drawing)?.motions ?? motionsIn(() => sceneOf(drawing))).times(only, held);

/** The motions of a drawing that is edited: those that play once play again and again, together. */
function liveMotionsOf(drawing: Drawing, redrawn: () => boolean) {
  const A_SECOND_PRESS_COMES_WITHIN_MS = 400;
  const NONE: readonly string[] = [];
  const env = toolEnvOf(drawing);
  const startedAt = performance.now();
  const secondsNow = () => (performance.now() - startedAt) / 1000;
  let shown = { scene: () => sceneOf(drawing), seconds: 0 };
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
  /** What moves now, and while the second of two presses can come also what did before the first */
  const moments = () => {
    const moment = { held: heldNow(), seconds: shown.seconds };
    return performance.now() < before.until ? [moment, before] : [moment];
  };
  const release = env?.showLive?.({
    begin(scene) {
      shown = { scene, seconds: secondsNow() };
    },
    draw(ctx, shapes, options) {
      const nodes = liveFrameOf(shown.scene(), shapes, { ...shown, held: heldNow() });
      if (nodes) paintNodes(ctx, nodes, options);
      else drawOrdered(ctx, shapes, options);
    },
    paint: paintNodes,
    moments,
    moves: (shape) => movesWith(shown.scene(), { ...shown, held: heldNow() }, shape),
    seen: (shape) => seenIn(sceneOf(drawing), shape, moments()),
  });

  let frame = 0;
  const isGoing = () => timesOf(drawing, undefined, heldNow()).isMoving;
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
    momentNow: () => ({ seconds: secondsNow(), held: heldNow() }),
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

  const lengthNow = () => {
    const { round, seconds, endless } = timesOf(drawing, only);
    return only === undefined ? { seconds, endless } : { seconds: round, endless: false };
  };
  const secondsPlayed = () => (performance.now() - startedAt) / 1000;

  const draw: DrawFrame = (ctx, scene, options) => {
    const playing = { seconds: secondsPlayed(), loop, only };
    const beside = only === undefined ? undefined : live?.momentNow();
    const nodes =
      toolEnvOf(drawing)?.motions?.frame(playing, beside) ?? frameOf(scene(), playing, beside);
    paintNodes(ctx, nodes, options);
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
      return timesOf(drawing).seconds;
    },
  };
  playerInternals.set(player, {
    moves: (id) => timesOf(drawing, id).isMoving,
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
