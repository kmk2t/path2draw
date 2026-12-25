import type { Drawing } from "../index.ts";
import { insetStart } from "../pointer/internals.ts";
import { BESIDE_A_BAR_CSS_PX, clearRoom, type Edges } from "./clear-room.ts";

export const LAYERS_BESIDE = ".p2d-app-side:not([aria-modal])";

export interface Floating {
  room(): Edges;
  sync(): void;
  watch(): void;
  destroy(): void;
}

export function floatOver(
  root: HTMLElement,
  stage: HTMLElement,
  drawing: Drawing,
  onRoom: () => void,
): Floating {
  root.toggleAttribute("data-p2d-float", true);

  const edgesOf = (selector: string): Edges | undefined => {
    const box = root.querySelector(selector)?.getBoundingClientRect();
    return box && box.width > 0 ? box : undefined;
  };
  const room = () =>
    clearRoom(stage.getBoundingClientRect(), {
      atTheSides: root.hasAttribute("data-p2d-low"),
      topWithItsGap: edgesOf(".p2d-app-top"),
      controls: edgesOf(".p2d-app-controls"),
      layers: edgesOf(LAYERS_BESIDE),
    });
  const sync = () => {
    const { width, height } = stage.getBoundingClientRect();
    if (!(width > 0 && height > 0)) return;
    const { left, top, right, bottom } = room();
    const covered = { left, top, right: width - right, bottom: height - bottom };
    for (const [side, pixels] of Object.entries(covered)) {
      root.style.setProperty(`--_p2d-${side}-gap`, `${Math.max(BESIDE_A_BAR_CSS_PX, pixels)}px`);
    }
    insetStart(drawing, { x: left, y: top });
    onRoom();
  };

  let observer: ResizeObserver | undefined;
  return {
    room,
    sync,
    watch() {
      sync();
      if (typeof ResizeObserver === "undefined") return;
      observer = new ResizeObserver(sync);
      for (const box of root.querySelectorAll(".p2d-app-frame, .p2d-app-top, .p2d-app-controls")) {
        observer.observe(box);
      }
    },
    destroy() {
      observer?.disconnect();
    },
  };
}
