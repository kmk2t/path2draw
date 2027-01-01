import type { DrawingChange, ShapeData } from "path2draw";
import { createRoom, type RoomMessage } from "path2draw/room";
import { type DrawingAppOptions, mountDrawingApp } from "path2draw/ui";
import { describe, expect, it } from "vitest";
import { DRAWING, dragOn, frame, LINE } from "../../testing/app-layers-mount.ts";
import { later } from "../../testing/ui.ts";

const shape = (id: string, d: string): ShapeData => ({
  id,
  z: id,
  d,
  style: { strokeStyle: "#e03131", lineWidth: 8 },
});
const CURVE = shape("curve", "M80 80C140 40 220 40 280 80");
const STRAIGHT = shape("line", "M500 120L700 280");

function mount(options: DrawingAppOptions = DRAWING) {
  const container = frame(1000, 640);
  const app = mountDrawingApp(container, options);
  later(() => app.destroy());
  const changes: DrawingChange[] = [];
  app.drawing.onChange((change) => changes.push(change));
  const sent: RoomMessage[] = [];
  const room = createRoom(app.drawing, { id: "me", send: (message) => sent.push(message) });
  const canvas = container.querySelector<HTMLCanvasElement>(".p2d-app-canvas") as HTMLCanvasElement;
  canvas.setPointerCapture = () => {}; // synthetic pointers cannot be captured
  const rows = () => [...container.querySelectorAll<HTMLElement>(".p2d-layer-row")];
  const inspector = () => container.querySelector<HTMLFieldSetElement>(".p2d-inspector");
  const width = () =>
    inspector()?.querySelector<HTMLInputElement>(".p2d-inspector-row > [type=number]")?.value;
  return { app, drawing: app.drawing, room, sent, changes, canvas, rows, inspector, width };
}

describe("a room on the drawing of the app", () => {
  it("lists the shapes it writes, and shows the details of a selected one as written", () => {
    const { drawing, room, rows, inspector, width, changes, sent } = mount();
    expect(room.receive({ type: "edit", shapes: { curve: CURVE, line: STRAIGHT } })).toBe(true);
    expect(rows()).toHaveLength(2);
    drawing.select(["line"]);
    expect(inspector()?.hidden).toBe(false);
    expect(width()).toBe("8");

    room.receive({
      type: "edit",
      shapes: { line: { ...STRAIGHT, style: { ...STRAIGHT.style, lineWidth: 3 } } },
    });
    expect(width()).toBe("3");
    room.receive({ type: "edit", shapes: { curve: null } });
    expect(rows()).toHaveLength(1);
    expect(changes.every((change) => Object.keys(change.shapes).length === 0)).toBe(true);
    expect(sent).toEqual([]);
  });

  it("empties the details when the selected shape is removed by the other", () => {
    const { drawing, room, rows, inspector, changes } = mount();
    room.receive({ type: "edit", shapes: { curve: CURVE, line: STRAIGHT } });
    drawing.select(["line"]);
    const calls = changes.length;
    room.receive({ type: "edit", shapes: { line: null } });
    expect(drawing.selection.ids).toEqual([]);
    expect(inspector()?.hidden).toBe(true);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.getAttribute("aria-current")).not.toBe("true");
    expect(changes).toHaveLength(calls);
  });

  it("sends what is drawn in the app, once for the line", () => {
    const { canvas, sent, drawing } = mount();
    dragOn(canvas, LINE);
    expect(sent.map((message) => message.type)).toEqual(["edit"]);
    const [edit] = sent;
    expect(edit?.type === "edit" && Object.keys(edit.shapes)).toEqual(
      drawing.shapes.map((s) => s.id),
    );
  });

  it("works also when the app makes its drawing at the size of the box, after its parts", () => {
    const { drawing, room, rows, inspector } = mount({});
    expect(room.receive({ type: "edit", shapes: { curve: CURVE, line: STRAIGHT } })).toBe(true);
    expect(rows()).toHaveLength(2);
    drawing.select(["line"]);
    room.receive({ type: "edit", shapes: { line: null } });
    expect(inspector()?.hidden).toBe(true);
    expect(rows()).toHaveLength(1);
  });
});

describe("the history buttons of the app, after an undo that changes nothing", () => {
  const drawnThenErased = () => {
    const mounted = mount();
    dragOn(mounted.canvas, LINE);
    const erase = Object.fromEntries(mounted.drawing.shapes.map((s) => [s.id, null]));
    expect(mounted.room.receive({ type: "edit", shapes: erase })).toBe(true);
    expect(mounted.drawing.shapes).toHaveLength(0);
    const named = (name: string) =>
      mounted.canvas
        .closest(".p2d-app")
        ?.querySelector<HTMLButtonElement>(
          `.p2d-history [aria-label="${name}"]`,
        ) as HTMLButtonElement;
    const undo = named("Undo");
    const redo = named("Redo");
    const buttons = () => [undo.disabled, redo.disabled];
    const history = () => [!mounted.drawing.canUndo, !mounted.drawing.canRedo];
    return { ...mounted, undo, redo, buttons, history };
  };
  const key = (canvas: HTMLElement, init: KeyboardEventInit) =>
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "z", bubbles: true, ...init }));

  it("follows canUndo and canRedo after the buttons Undo and Redo", () => {
    const { undo, redo, buttons, history } = drawnThenErased();
    expect(buttons()).toEqual([false, true]);
    undo.click();
    expect(history()).toEqual([true, false]);
    expect(buttons()).toEqual(history());
    redo.click();
    expect(history()).toEqual([false, true]);
    expect(buttons()).toEqual(history());
  });

  it("follows canUndo and canRedo after the keys of Undo and Redo", () => {
    const { canvas, buttons, history } = drawnThenErased();
    key(canvas, { ctrlKey: true });
    expect(history()).toEqual([true, false]);
    expect(buttons()).toEqual(history());
    key(canvas, { ctrlKey: true, shiftKey: true });
    expect(history()).toEqual([false, true]);
    expect(buttons()).toEqual(history());
  });
});
// 時間を測るための一時的な行
