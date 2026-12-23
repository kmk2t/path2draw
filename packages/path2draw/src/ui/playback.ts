import type { Drawing } from "../index.ts";
import { type PlayerInternals, playerInternals } from "../pointer/internals.ts";
import type { DrawingAppOptions, DrawingPlayer } from "../publicInterface.ts";
import { mountButtons } from "./buttons.ts";
import type { Editor } from "./editor.ts";
import { createSvgIcon } from "./svg.ts";
import type { Part } from "./toolbar.ts";

type Animate = NonNullable<DrawingAppOptions["animate"]>;

const PLAY_ICON = () => createSvgIcon("M7 4.5v15l12-7.5z");
const STOP_ICON = () => createSvgIcon("M6 6h12v12H6z");

/** The motions of the drawing as the parts of the app play them. */
export interface Playback {
  /** True while the whole drawing plays, not while one shape is previewed. */
  readonly playing: boolean;
  readonly previewing: boolean;
  moves(id?: string): boolean;
  play(): void;
  preview(id: string): void;
  stop(): void;
  /** Calls the listener when something starts to play and when it stops. */
  onChange(listener: () => void): void;
}

function internalsOf(player: DrawingPlayer): PlayerInternals {
  const inner = playerInternals.get(player);
  if (!inner) {
    throw new TypeError("mountDrawingApp: animate must be the animate of path2draw/animate");
  }
  return inner;
}

/** The SVG that the app saves: one that moves when it has `animate` and a shape has a motion. */
export function drawingSvg(drawing: Drawing, animate: Animate | undefined): string {
  const options = { precision: 2 };
  return animate ? internalsOf(animate(drawing)).toSVG(options) : drawing.toSVG(options);
}

/** `connect` gives it the drawing, which the app may make after its parts. */
export function createPlayback(animate: Animate) {
  let player: DrawingPlayer | undefined;
  let inner: PlayerInternals | undefined;
  let stopListening = () => {};
  const listeners = new Set<() => void>();
  const playback: Playback = {
    get playing() {
      return !!player?.playing && !inner?.previewing;
    },
    get previewing() {
      return !!inner?.previewing;
    },
    moves: (id) => !!inner?.moves(id),
    play: () => player?.play({ loop: true }),
    preview: (id) => inner?.preview(id),
    stop: () => player?.stop(),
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
      tell();
    },
    destroy() {
      stopListening();
      player?.stop();
    },
  };
}

/** One button: Play, which is Stop while the drawing plays. It is disabled while nothing moves. */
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
        currentFace: () => (playback.playing ? stop : play),
        disabled: () => isDisabledByThePage() || !(playback.playing || playback.moves()),
        click: () => (playback.playing ? playback.stop() : playback.play()),
      },
    ],
  });
  playback.onChange(part.sync);
  return part;
}
