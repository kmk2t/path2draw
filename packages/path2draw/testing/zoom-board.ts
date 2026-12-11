import { type FakeStore, fakeStore, type Patch, type Shape } from "./fake-store.ts";
import { RESIZES_WITH_TWO_FINGERS } from "./tool.ts";

export const LEFT = 20;
export const TOP = 30;
export const CSS_WIDTH = 400;
export const CSS_HEIGHT = 300;
export const DRAWING_WIDTH = 800;
export const DRAWING_HEIGHT = 600;
const UNITS_PER_CSS_PX_AT_ZOOM_1 = DRAWING_WIDTH / CSS_WIDTH;

export const clientOf = (x: number, y: number) => ({
  clientX: LEFT + x / UNITS_PER_CSS_PX_AT_ZOOM_1,
  clientY: TOP + y / UNITS_PER_CSS_PX_AT_ZOOM_1,
});

export const makeResizingTool = (): object =>
  Object.assign(() => null, { [RESIZES_WITH_TWO_FINGERS]: true });
export const resizingTool: object = makeResizingTool();
export const plainTool: object = () => null;

interface View {
  zoom: number;
  x: number;
  y: number;
}

type Gestures = (
  canvas: HTMLCanvasElement,
  drawing: unknown,
  cancelDrag: () => void,
  env: unknown,
  scrollable: () => boolean,
) => { ownsPress(event: PointerEvent): boolean; destroy(): void };

export interface ZoomBoardOptions {
  gestures: unknown;
  tool?: object;
  maxZoom?: number;
  shapes?: readonly Shape[];
}

export function zoomBoard(options: ZoomBoardOptions) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:${LEFT}px;top:${TOP}px;width:${CSS_WIDTH}px;height:${CSS_HEIGHT}px`;
  document.body.append(canvas);
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured

  const store: FakeStore = fakeStore(options.shapes ?? [], {
    width: DRAWING_WIDTH,
    height: DRAWING_HEIGHT,
  });
  let view: View = { zoom: 1, x: 0, y: 0 };
  const maxZoom = options.maxZoom ?? 8;
  const pans: [number, number][] = [];
  const unitsPerPixel = (): number => DRAWING_WIDTH / (CSS_WIDTH * view.zoom);

  function setView(zoom: number, x: number, y: number): void {
    view = {
      zoom,
      x: Math.min(DRAWING_WIDTH - DRAWING_WIDTH / zoom, Math.max(0, x)),
      y: Math.max(0, Math.min(DRAWING_HEIGHT - DRAWING_HEIGHT / zoom, y)),
    };
  }

  const drawing = {
    tool: options.tool,
    get zoom(): number {
      return view.zoom;
    },
    maxZoom,
    pointOf({ clientX, clientY }: { clientX: number; clientY: number }): { x: number; y: number } {
      const rect = canvas.getBoundingClientRect();
      return {
        x: view.x + ((clientX - rect.left) * DRAWING_WIDTH) / (rect.width * view.zoom),
        y: view.y + ((clientY - rect.top) * DRAWING_HEIGHT) / (rect.height * view.zoom),
      };
    },
    zoomAt(zoom: number, x: number, y: number): void {
      const next = Math.min(maxZoom, Math.max(1, zoom));
      setView(next, x - ((x - view.x) * view.zoom) / next, y - ((y - view.y) * view.zoom) / next);
    },
    panBy(dx: number, dy: number): void {
      pans.push([dx, dy]);
      setView(view.zoom, view.x + dx * unitsPerPixel(), view.y + dy * unitsPerPixel());
    },
  };

  let scrollableOverride: boolean | null = null;
  let selected: string | null = null;
  const drafts: (readonly Patch[])[] = [];
  const env = {
    store,
    select: (id: string | null) => {
      selected = id;
    },
    selected: () => selected,
    setDraft: (patches: readonly Patch[]) => {
      drafts.push(patches);
    },
    unitsPerPixel,
  };
  const cancelDrags: number[] = [];
  const parts = (options.gestures as Gestures)(
    canvas,
    drawing,
    () => cancelDrags.push(cancelDrags.length + 1),
    env,
    () => scrollableOverride ?? view.zoom > 1,
  );

  type At = { clientX: number; clientY: number };
  return {
    canvas,
    store,
    drawing,
    parts,
    cancelDrags,
    drafts,
    pans,
    select: (id: string | null) => {
      selected = id;
    },
    selected: () => selected,
    setScrollable: (value: boolean | null) => {
      scrollableOverride = value;
    },
    pointAt: (at: At) => drawing.pointOf(at),
    pointer: (type: string, at: At, init: PointerEventInit = {}): boolean =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: "mouse",
          button: 0,
          buttons: 1,
          ...at,
          ...init,
        }),
      ),
    wheel: (at: At, init: WheelEventInit): boolean =>
      canvas.dispatchEvent(
        new WheelEvent("wheel", { bubbles: true, cancelable: true, ...at, ...init }),
      ),
    remove: () => {
      parts.destroy();
      canvas.remove();
    },
  };
}

export type ZoomBoard = ReturnType<typeof zoomBoard>;
