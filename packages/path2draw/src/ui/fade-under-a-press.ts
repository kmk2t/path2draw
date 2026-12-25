import { LAYERS_BESIDE } from "./floating.ts";

const FADES_THIS_NEAR_CSS_PX = 16;
const CLUSTERS = `.p2d-history, .p2d-zoom, .p2d-app-files, .p2d-app-controls, ${LAYERS_BESIDE}`;

/** Fades the bars that float over the canvas while it is pressed near them. Returns a function that ends it. */
export function fadeUnderAPress(root: HTMLElement, canvas: HTMLCanvasElement): () => void {
  const pressing = new Map<number, PointerEvent>();
  const fade = () => {
    const points = [...pressing.values()];
    for (const cluster of root.querySelectorAll(CLUSTERS)) {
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
  return () => events.abort();
}
