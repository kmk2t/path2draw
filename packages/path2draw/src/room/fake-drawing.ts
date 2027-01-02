import { vi } from "vitest";
import { type DrawingInternals, internals, type Painter } from "../pointer/internals.ts";
import type { Drawing, DrawingChange, ShapeChanges, ShapeData } from "../publicInterface.ts";

export function stubFrames(): (time?: number) => void {
  let waiting = new Map<number, FrameRequestCallback>();
  let count = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    waiting.set(++count, callback);
    return count;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => waiting.delete(id));
  return (time = 0) => {
    const callbacks = [...waiting.values()];
    waiting = new Map();
    for (const callback of callbacks) callback(time);
  };
}

export function fakeDrawing(written = true) {
  const listeners = new Set<(change: DrawingChange) => void>();
  const writeListeners = new Set<(change: DrawingChange) => void>();
  const canvas = new EventTarget();
  let pointerListeners = 0;
  const { addEventListener, removeEventListener } = canvas;
  canvas.addEventListener = (...args: Parameters<EventTarget["addEventListener"]>) => {
    pointerListeners++;
    addEventListener.apply(canvas, args);
  };
  canvas.removeEventListener = (...args: Parameters<EventTarget["removeEventListener"]>) => {
    pointerListeners--;
    removeEventListener.apply(canvas, args);
  };
  const painters = new Set<Painter>();
  const frozen: (readonly string[])[] = [];
  const shapes = new Map<string, ShapeData>();
  const state = { selected: [] as string[], redraws: 0, active: false, destroyed: false };
  const drawing = {
    width: 800,
    height: 600,
    get active() {
      return state.active;
    },
    get selection() {
      return { ids: state.selected, shapes: [], bounds: null };
    },
    getByIds: (ids: readonly string[]) => ids.flatMap((id) => shapes.get(id) ?? []),
    pointOf: (event: { clientX: number; clientY: number }) => ({
      x: event.clientX,
      y: event.clientY,
    }),
    redraw: () => {
      state.redraws++;
    },
    onChange(listener: (change: DrawingChange) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as Drawing;
  const writes: ShapeChanges[] = [];
  internals.set(drawing, {
    destroyed: () => state.destroyed,
    writeShapes(changes) {
      writes.push(changes);
      return written;
    },
    onWrite(listener) {
      writeListeners.add(listener);
      return () => writeListeners.delete(listener);
    },
    freezeShapes: (ids) => frozen.push([...ids].sort()),
    frozenShapes: () => new Set(frozen.at(-1) ?? []),
    onFreeze: () => () => {},
    canvas: canvas as HTMLCanvasElement,
    onPaint(painter) {
      painters.add(painter);
      return () => painters.delete(painter);
    },
  } as Omit<DrawingInternals, "env" | "patchesOf" | "align"> as DrawingInternals);
  const change = (changed: ShapeChanges, more: Partial<DrawingChange> = {}) => {
    for (const listener of listeners)
      listener({ shapes: changed, selection: false, view: false, ...more });
  };
  return {
    drawing,
    writes,
    change,
    pressing(changed: ShapeChanges) {
      state.active = true;
      change(changed);
    },
    lift(changed: ShapeChanges) {
      state.active = false;
      change(changed);
    },
    destroyDrawing() {
      state.destroyed = true;
    },
    letGo() {
      state.active = false;
    },
    select(...ids: string[]) {
      state.selected = ids;
      change({}, { selection: true });
    },
    point(at: { x: number; y: number } | null) {
      canvas.dispatchEvent(
        at
          ? Object.assign(new Event("pointermove"), { clientX: at.x, clientY: at.y })
          : new Event("pointerleave"),
      );
    },
    selectionLeftByAWrite(...ids: string[]) {
      state.selected = ids;
      for (const listener of writeListeners) {
        listener({ shapes: {}, selection: true, view: false });
      }
    },
    has(shape: ShapeData) {
      shapes.set(shape.id, shape);
    },
    state,
    frozen,
    painters,
    listening: () => listeners.size,
    writeListening: () => writeListeners.size,
    pointerListening: () => pointerListeners,
  };
}
