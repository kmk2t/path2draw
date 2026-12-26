import type { Drawing } from "../index.ts";
import { insetStart } from "../pointer/internals.ts";
import { BESIDE_A_BAR_CSS_PX, clearRoom, type Edges } from "./clear-room.ts";

const FADES_THIS_NEAR_CSS_PX = 16;
const LAYERS_BESIDE = ".p2d-app-side:not([aria-modal])";
const CLUSTERS = `.p2d-history, .p2d-zoom, .p2d-app-files, .p2d-app-controls, ${LAYERS_BESIDE}`;

export interface Floating {
  room(): Edges;
  sync(): void;
  watch(): void;
  destroy(): void;
}

export function floatOver(
  root: HTMLElement,
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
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

  const pressing = new Map<number, PointerEvent>();
  // Looked for once a press, not on each move: the list of the shapes has many elements to go through
  let clusters: readonly Element[] = [];
  const fade = () => {
    const points = [...pressing.values()];
    for (const cluster of clusters) {
      const { left, top, right, bottom } = cluster.getBoundingClientRect();
      const near = points.some(
        ({ clientX: x, clientY: y }) =>
          x > left - FADES_THIS_NEAR_CSS_PX &&
          x < right + FADES_THIS_NEAR_CSS_PX &&
          y > top - FADES_THIS_NEAR_CSS_PX &&
          y < bottom + FADES_THIS_NEAR_CSS_PX,
      );
      cluster.toggleAttribute("data-p2d-under", near);
    }
  };
  const press = (event: PointerEvent) => {
    if (!pressing.has(event.pointerId)) clusters = [...root.querySelectorAll(CLUSTERS)];
    pressing.set(event.pointerId, event);
    fade();
  };
  const release = (event: PointerEvent) => {
    if (pressing.delete(event.pointerId)) fade();
  };
  const move = (event: PointerEvent) => {
    if (!pressing.has(event.pointerId)) return;
    const releasedOutOfSight = event.buttons === 0;
    if (releasedOutOfSight) release(event);
    else press(event);
  };
  const events = new AbortController();
  const { signal } = events;
  canvas.addEventListener("pointerdown", press, { signal });
  window.addEventListener("pointermove", move, { signal });
  window.addEventListener("pointerup", release, { signal });
  window.addEventListener("pointercancel", release, { signal });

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
      events.abort();
    },
  };
}
