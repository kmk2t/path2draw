import { IDENTITY } from "../core/matrix.ts";
import type { Patch, Shape, ShapeId } from "../core/types.ts";
import type { CanvasChange, ZoomGestures, ZoomGesturesOptions } from "../publicInterface.ts";
import type { Drawing } from "./attach.ts";
import {
  frameContains,
  scaledAround,
  selectedShapesIn,
  selectionBoxOfShapes,
  smallestFactor,
  thoseAlong,
  toolResizesWithTwoFingers,
  writeExisting,
} from "./frame.ts";
import { checkOptionalBoolean, type ToolEnv } from "./tool.ts";

export type { ZoomGestures, ZoomGesturesOptions };

export interface ZoomGesturesParts {
  ownsPress(event: PointerEvent): boolean;
  destroy(): void;
}

export type ZoomGesturesFunction = ((
  canvas: HTMLCanvasElement,
  drawing: Drawing,
  cancelDrag: () => void,
  env: ToolEnv,
  wheelScrollsTheDrawing: (dx: number, dy: number) => boolean,
) => ZoomGesturesParts) & { readonly max?: number };

interface Point {
  x: number;
  y: number;
}

interface Resize {
  shapes: readonly Shape[];
  distance: number;
  around: Point;
  smallest: number;
  patches: Patch[];
  along: readonly ShapeId[];
}

const WHEEL_LINE_PX = 16;
const WHEEL_STEP_PX = 50;
const WHEEL_PX_PER_DOUBLING = 100;

const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

export function zoomGestures(options: ZoomGesturesOptions = {}): ZoomGestures {
  const { max } = options;
  if (max !== undefined) {
    if (typeof max !== "number") throw new TypeError("zoomGestures: max must be a number");
    if (!Number.isFinite(max) || max < 1) {
      throw new RangeError("zoomGestures: pass a finite max of at least 1");
    }
  }
  checkOptionalBoolean("zoomGestures", "pinchResizesSelection", options.pinchResizesSelection);
  const pinchResizesSelection = options.pinchResizesSelection ?? true;
  const attach: ZoomGesturesFunction = Object.assign(
    (
      canvas: HTMLCanvasElement,
      drawing: Drawing,
      cancelDrag: () => void,
      env: ToolEnv,
      wheelScrollsTheDrawing: (dx: number, dy: number) => boolean,
    ): ZoomGesturesParts => {
      const touches = new Map<number, Point>();
      let pan: (Point & { id: number }) | null = null;
      let space = false;
      let over = false;
      const cursor = canvas.style.cursor;
      let selectedAtTheFirstFinger: readonly ShapeId[] = [];
      let resize: Resize | null = null;

      const inDrawing = ({ x, y }: Point): Point => {
        const point = drawing.pointOf({ clientX: x, clientY: y });
        return { x: point.x, y: point.y };
      };

      const resizeOfTheSelection = (a: Point, b: Point): Resize | null => {
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (!pinchResizesSelection || !distance || !toolResizesWithTwoFingers(drawing.tool)) {
          return null;
        }
        const shapes = selectedShapesIn(env.store.getScene(), {
          selection: () => selectedAtTheFirstFinger,
        });
        const unitsPerCssPx = env.unitsPerPixel?.() ?? 1;
        const box = selectionBoxOfShapes(shapes, unitsPerCssPx);
        const [p, q] = [inDrawing(a), inDrawing(b)];
        if (!box || !frameContains(box, p.x, p.y) || !frameContains(box, q.x, q.y)) return null;
        env.select?.(shapes.map((shape) => shape.id));
        const along = thoseAlong(env.store.getScene(), shapes);
        return {
          shapes: [...shapes, ...along],
          along: along.map((shape) => shape.id),
          distance,
          around: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 },
          smallest: smallestFactor(box, unitsPerCssPx),
          patches: [],
        };
      };

      const endResize = (write: boolean): void => {
        const { shapes = [], patches = [] } = resize ?? {};
        resize = null;
        env.setDraft([]);
        if (write) writeExisting(env, shapes, patches);
      };

      const zoomAround = (factor: number, clientX: number, clientY: number): CanvasChange => {
        const { x, y } = drawing.pointOf({ clientX, clientY });
        const { view } = drawing;
        const zoom = view.zoom * factor;
        const limit = max ?? view.maxZoom;
        return {
          zoom: factor > 1 ? Math.min(zoom, Math.max(limit, view.zoom)) : zoom,
          at: { x, y },
        };
      };

      const wheel = (e: WheelEvent): void => {
        const unit =
          e.deltaMode === 1 ? WHEEL_LINE_PX : e.deltaMode === 2 ? canvas.clientHeight : 1;
        let dx = e.deltaX * unit;
        let dy = e.deltaY * unit;
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const step = Math.max(-WHEEL_STEP_PX, Math.min(WHEEL_STEP_PX, dy));
          drawing.changeCanvas(
            zoomAround(2 ** (-step / WHEEL_PX_PER_DOUBLING), e.clientX, e.clientY),
          );
        } else {
          if (e.shiftKey && !dx) [dx, dy] = [dy, 0];
          if (wheelScrollsTheDrawing(dx, dy)) e.preventDefault();
        }
      };

      const down = (e: PointerEvent): void => {
        if (e.pointerType === "touch") {
          touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (touches.size === 1) selectedAtTheFirstFinger = [...(env.selection?.() ?? [])];
          if (touches.size === 2) {
            cancelDrag();
            const [a, b] = [...touches.values()] as [Point, Point];
            resize = resizeOfTheSelection(a, b);
          }
        } else if (e.button === 1 || (space && e.button === 0)) {
          e.preventDefault();
          pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {
            // A synthetic pointer cannot be captured
          }
        }
      };

      const move = (e: PointerEvent): void => {
        const now = { x: e.clientX, y: e.clientY };
        if (pan?.id === e.pointerId) {
          drawing.changeCanvas({ scrollBy: { x: pan.x - now.x, y: pan.y - now.y } });
          pan = { ...pan, ...now };
          return;
        }
        const before = touches.get(e.pointerId);
        if (!before) return;
        const [a, b] = touches.values();
        if (b && (before === a || before === b)) {
          const other = before === a ? b : (a as Point);
          const distance = Math.hypot(before.x - other.x, before.y - other.y);
          const mid = { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 };
          if (resize) {
            const { shapes, around, smallest } = resize;
            const factor = Math.max(
              smallest,
              Math.hypot(now.x - other.x, now.y - other.y) / resize.distance,
            );
            resize.patches = shapes.map(({ id, transform }) => ({
              op: "update",
              id,
              props: { transform: scaledAround(transform ?? IDENTITY, factor, around.x, around.y) },
            }));
            env.setDraft(resize.patches, resize.along);
          } else {
            drawing.changeCanvas({
              ...(distance > 0 &&
                zoomAround(Math.hypot(now.x - other.x, now.y - other.y) / distance, mid.x, mid.y)),
              scrollBy: { x: mid.x - (now.x + other.x) / 2, y: mid.y - (now.y + other.y) / 2 },
            });
          }
        }
        touches.set(e.pointerId, now);
      };

      const up = (e: PointerEvent): void => {
        if (touches.delete(e.pointerId) && resize) endResize(e.type === "pointerup");
        if (pan?.id === e.pointerId) pan = null;
      };

      const key = (e: KeyboardEvent): void => {
        if (e.code !== "Space" || isTextField(e.target)) return;
        const pressed = e.type === "keydown";
        const root = canvas.getRootNode();
        const active =
          "activeElement" in root ? (root as Document | ShadowRoot).activeElement : null;
        if (pressed && !space && !over && active !== canvas) return;
        if (pressed) e.preventDefault();
        space = pressed;
        canvas.style.cursor = pressed ? "grab" : cursor;
      };

      const releaseSpace = (): void => {
        space = false;
        canvas.style.cursor = cursor;
      };
      const enter = (): void => {
        over = true;
      };
      const leave = (): void => {
        over = false;
      };
      const prevent = (e: Event): void => e.preventDefault();

      const listeners: [EventTarget, string, (e: never) => void, AddEventListenerOptions?][] = [
        [canvas, "wheel", wheel, { passive: false }],
        [canvas, "pointerdown", down, { capture: true }],
        [canvas, "pointermove", move],
        [canvas, "pointerup", up],
        [canvas, "pointercancel", up],
        [canvas, "pointerenter", enter],
        [canvas, "pointerleave", leave],
        // Safari zooms the page on a pinch unless these are stopped
        [canvas, "gesturestart", prevent],
        [canvas, "gesturechange", prevent],
        [window, "keydown", key],
        [window, "keyup", key],
        [window, "blur", releaseSpace],
      ];
      for (const [target, type, listener, opts] of listeners) {
        target.addEventListener(type, listener as EventListener, opts);
      }
      return {
        ownsPress: (e) => space && e.pointerType !== "touch",
        destroy() {
          for (const [target, type, listener, opts] of listeners) {
            target.removeEventListener(type, listener as EventListener, opts);
          }
          if (resize) endResize(false);
          releaseSpace();
        },
      };
    },
    { max },
  );
  return attach as unknown as ZoomGestures;
}
