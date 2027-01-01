import type { Drawing } from "../index.ts";
import { type PlayerInternals, playerInternals } from "../pointer/internals.ts";
import type { DrawingAppOptions, DrawingPlayer, ToAnimatedSVGOptions } from "../publicInterface.ts";
import { mountButtons } from "./buttons.ts";
import type { Editor } from "./editor.ts";
import { createSvgIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

type Animate = NonNullable<DrawingAppOptions["animate"]>;

const PLAY_ICON = () => createSvgIcon("M7 4.5v15l12-7.5z");
const STOP_ICON = () => createSvgIcon("M6 6h12v12H6z");

export interface Playback {
  readonly playing: boolean;
  readonly previewing: boolean;
  /** Something moves on the canvas, also while it is edited. */
  readonly isOn: boolean;
  moves(id?: string): boolean;
  /** Lets everything move while the drawing is edited. */
  start(): void;
  preview(id: string): void;
  /** Ends a preview, or what the page plays. What moves while the drawing is edited goes on. */
  end(): void;
  /** Stops everything. */
  stop(): void;
  /** Stops everything while the page disables the app. */
  pause(isPaused: boolean): void;
  onChange(listener: () => void): void;
}

function internalsOf(player: DrawingPlayer): PlayerInternals {
  const inner = playerInternals.get(player);
  if (!inner) {
    throw new TypeError("mountDrawingApp: animate must be the animate of path2draw/animate");
  }
  return inner;
}

export const movesIn = (drawing: Drawing, animate: Animate | undefined): boolean =>
  !!animate && internalsOf(animate(drawing)).moves();

export function drawingSvg(
  drawing: Drawing,
  animate: Animate | undefined,
  { loop, ...rest }: ToAnimatedSVGOptions = { precision: 2 },
): string {
  const options = animate ? { ...rest, loop } : rest;
  return animate ? internalsOf(animate(drawing)).toSVG(options) : drawing.toSVG(options);
}

export function createPlayback(animate: Animate) {
  let player: DrawingPlayer | undefined;
  let inner: PlayerInternals | undefined;
  let stopListening = () => {};
  let goesOnAfterThePause = false;
  const listeners = new Set<() => void>();
  const setLive = (live: boolean) => {
    if (inner) inner.live = live;
  };
  const playback: Playback = {
    get playing() {
      return !!player?.playing && !inner?.previewing;
    },
    get previewing() {
      return !!inner?.previewing;
    },
    get isOn() {
      return !!player?.playing || (!!inner?.live && inner.moves());
    },
    moves: (id) => !!inner?.moves(id),
    start: () => setLive(true),
    preview: (id) => inner?.preview(id),
    end: () => inner?.end(),
    stop: () => player?.stop(),
    pause(isPaused) {
      if (isPaused) {
        goesOnAfterThePause ||= !!inner?.live;
        player?.stop();
      } else if (goesOnAfterThePause) {
        goesOnAfterThePause = false;
        setLive(true);
      }
    },
    onChange(listener) {
      listeners.add(listener);
    },
  };
  const tell = () => {
    for (const listener of listeners) listener();
  };
  return {
    playback,
    connect(drawing: Drawing) {
      player = animate(drawing);
      inner = internalsOf(player);
      stopListening = inner.onChange(tell);
      setLive(!matchMedia("(prefers-reduced-motion: reduce)").matches);
      tell();
    },
    destroy() {
      stopListening();
      player?.stop();
    },
  };
}

export function mountPlay(
  container: HTMLElement,
  editor: Editor,
  playback: Playback,
  isDisabledByThePage: () => boolean,
): Part {
  const { labels } = editor;
  const play = { name: labels.play, icon: PLAY_ICON, caption: labels.play };
  const stop = { name: labels.stop, icon: STOP_ICON, caption: labels.stop };
  const part = mountButtons(container, editor, {
    kind: "play",
    legend: labels.motion,
    buttons: [
      {
        ...play,
        worksInADisabledEditor: true,
        currentFace: () => (playback.isOn ? stop : play),
        disabled: () => isDisabledByThePage() || !(playback.isOn || playback.moves()),
        click: () => (playback.isOn ? playback.stop() : playback.start()),
      },
    ],
  });
  playback.onChange(part.sync);
  return part;
}
