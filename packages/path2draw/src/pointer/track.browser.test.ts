import { afterEach, describe, expect, it } from "vitest";
import { type Drag, type PointerSample, trackPointer } from "./track.ts";

const els: HTMLElement[] = [];
function setup(opts: { startNull?: boolean } = {}) {
  const el = document.createElement("div");
  // 400×400 logical coordinates, displayed at 200×100 (shrunk)
  el.style.cssText = "position:fixed;left:20px;top:30px;width:200px;height:100px";
  document.body.append(el);
  els.push(el);
  const log: string[] = [];
  const moves: PointerSample[] = [];
  const starts: PointerSample[] = [];
  const hovers: (PointerSample | null)[] = [];
  const drag: Drag = {
    move: (s) => moves.push(...s),
    end: () => log.push("end"),
    cancel: () => log.push("cancel"),
  };
  const tracker = trackPointer(el, {
    size: () => ({ width: 400, height: 400 }),
    start: (s) => {
      starts.push(s);
      return opts.startNull ? null : drag;
    },
    hover: (s) => hovers.push(s),
  });
  return { el, tracker, log, moves, starts, hovers };
}

function fire(el: HTMLElement, type: string, init: PointerEventInit = {}): PointerEvent {
  const e = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    isPrimary: true,
    pointerType: "mouse",
    button: 0,
    clientX: 20,
    clientY: 30,
    ...init,
  });
  el.dispatchEvent(e);
  return e;
}

afterEach(() => {
  for (const e of els.splice(0)) e.remove();
});

describe("trackPointer", () => {
  it("a non-primary pointer or the right button does not start", () => {
    const { el, starts, tracker } = setup();
    fire(el, "pointerdown", { isPrimary: false });
    fire(el, "pointerdown", { button: 2 });
    expect(starts).toHaveLength(0);
    expect(tracker.active).toBe(false);
  });

  it("converts coordinates to logical coordinates (even when shrunk)", () => {
    const { el, starts } = setup();
    fire(el, "pointerdown", { clientX: 120, clientY: 80 });
    expect(starts[0]).toMatchObject({ x: 200, y: 200, pressure: null, pointerType: "mouse" });
  });

  it("only a pen reports pressure", () => {
    const { el, starts } = setup();
    fire(el, "pointerdown", { pointerType: "pen", pressure: 0.7, buttons: 1 });
    expect(starts[0]?.pressure).toBeCloseTo(0.7, 5);
  });

  it("everything from getCoalescedEvents reaches move", () => {
    const { el, moves } = setup();
    fire(el, "pointerdown");
    const e = new PointerEvent("pointermove", { pointerId: 1, isPrimary: true });
    const mk = (x: number) =>
      new PointerEvent("pointermove", { pointerId: 1, clientX: 20 + x, clientY: 30 });
    e.getCoalescedEvents = () => [mk(10), mk(20), mk(30)];
    el.dispatchEvent(e);
    expect(moves.map((m) => m.x)).toEqual([20, 40, 60]);
  });

  it("pointercancel and cancel() call Drag.cancel exactly once", () => {
    const a = setup();
    fire(a.el, "pointerdown");
    fire(a.el, "pointercancel");
    a.tracker.cancel();
    fire(a.el, "pointerup");
    expect(a.log).toEqual(["cancel"]);
    const b = setup();
    fire(b.el, "pointerdown");
    b.tracker.cancel();
    b.tracker.cancel();
    fire(b.el, "pointercancel");
    expect(b.log).toEqual(["cancel"]);
    expect(b.tracker.active).toBe(false);
  });

  it("pointerup calls end", () => {
    const { el, log, tracker } = setup();
    fire(el, "pointerdown");
    expect(tracker.active).toBe(true);
    fire(el, "pointerup");
    expect(log).toEqual(["end"]);
    expect(tracker.active).toBe(false);
  });

  it("does not track when start returns null", () => {
    const { el, tracker, moves } = setup({ startNull: true });
    const e = fire(el, "pointerdown");
    fire(el, "pointermove", { clientX: 50 });
    expect(tracker.active).toBe(false);
    expect(moves).toHaveLength(0);
    expect(e.defaultPrevented).toBe(false);
  });

  it("while tracking, calls preventDefault and suppresses contextmenu", () => {
    const { el } = setup();
    expect(fire(el, "pointerdown").defaultPrevented).toBe(true);
    const c = new Event("contextmenu", { cancelable: true, bubbles: true });
    el.dispatchEvent(c);
    expect(c.defaultPrevented).toBe(true);
  });

  it("hover fires on every move (even while tracking). When not tracking and the pointer leaves, it is null", () => {
    const { el, hovers } = setup();
    fire(el, "pointermove");
    fire(el, "pointerleave");
    expect(hovers.map((h) => (h ? h.x : null))).toEqual([0, null]);
    fire(el, "pointerdown");
    fire(el, "pointermove", { clientX: 70 });
    fire(el, "pointerleave");
    expect(hovers).toHaveLength(3);
  });

  it("nothing is called after destroy", () => {
    const { el, tracker, log, starts, moves, hovers } = setup();
    tracker.destroy();
    fire(el, "pointerdown");
    fire(el, "pointermove");
    fire(el, "pointerup");
    expect([log.length, starts.length, moves.length, hovers.length]).toEqual([0, 0, 0, 0]);
  });
});
