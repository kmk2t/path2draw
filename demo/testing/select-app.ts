import type { Drawing, PathStyle, ShapeData } from "path2draw";
import type { DrawingAppOptions } from "path2draw/ui";
import { mountApp } from "./app-layers-mount.ts";
import { paperBox } from "./paper.ts";
import { matrixOf, shapeOf } from "./shapes.ts";

export type XY = readonly [x: number, y: number];
export type Who = "mouse" | "touch";

export const INK: PathStyle = { strokeStyle: "#111111", lineWidth: 6 };
export const FILLED: PathStyle = { ...INK, fillStyle: "#cccccc" };
export const CURVE = "M100 100c40 -60 80 -60 120 0c40 60 80 60 120 0";
export const MIDDLE_OF_CURVE: XY = [220, 100];
export const RECT = "M100 100H300V200H100Z";
export const IN_RECT: XY = [150, 170];
export const NOWHERE: XY = [600, 500];

const LONG_AFTER_ANY_PRESS_MS = 5000;
const SOON_MS = 100;

export function selectApp(
  shapes: Parameters<Drawing["update"]>[0],
  options: DrawingAppOptions = {},
  who: Who = "mouse",
) {
  const parts = mountApp({ tool: "select", ...options });
  const { app, drawing, root, canvas } = parts;
  drawing.update(shapes);
  let now = 0;

  const fire = (type: string, [x, y]: XY, init: PointerEventInit = {}): void => {
    const paper = paperBox(canvas);
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      pointerType: who,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      clientX: paper.left + (x * paper.width) / drawing.width,
      clientY: paper.top + (y * paper.height) / drawing.height,
      ...init,
    });
    Object.defineProperty(event, "timeStamp", { value: now });
    canvas.dispatchEvent(event);
  };
  const down = (at: XY, init?: PointerEventInit): void => {
    now += LONG_AFTER_ANY_PRESS_MS;
    fire("pointerdown", at, init);
  };
  const press = (at: XY, init?: PointerEventInit): void => {
    down(at, init);
    fire("pointerup", at, init);
  };
  const pressSoonAfter = (at: XY): void => {
    now += SOON_MS;
    fire("pointerdown", at);
    fire("pointerup", at);
  };
  const pressTwice = (at: XY): void => {
    press(at);
    pressSoonAfter(at);
  };
  const drag = (from: XY, to: XY, init?: PointerEventInit): void => {
    down(from, init);
    const STEPS = 5;
    for (let i = 1; i <= STEPS; i++) {
      const t = i / STEPS;
      fire("pointermove", [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], init);
    }
    fire("pointerup", to, init);
  };
  const pinch = (first: readonly XY[], second: XY, apart: number): void => {
    const [start, ...moves] = first as [XY, ...XY[]];
    const other = { pointerId: 2, isPrimary: false };
    down(start);
    for (const at of moves) fire("pointermove", at);
    const last = first.at(-1) ?? start;
    fire("pointerdown", second, other);
    const paper = paperBox(canvas);
    const k = paper.width / drawing.width;
    const clientOf = ([x, y]: XY, dx: number): PointerEventInit => ({
      clientX: paper.left + x * k + dx,
      clientY: paper.top + y * k,
    });
    for (let i = 1; i <= 5; i++) {
      fire("pointermove", last, clientOf(last, (-apart * i) / 5));
      fire("pointermove", second, { ...clientOf(second, (apart * i) / 5), ...other });
    }
    fire("pointerup", second, { ...clientOf(second, apart), ...other });
    fire("pointerup", last, clientOf(last, -apart));
  };

  const marks = () => {
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    const seen = { dots: 0, chosen: 0, corners: 0, rotates: 0, framed: false };
    let afterArc = false;
    const { arc, beginPath, closePath, rect, strokeRect } = ctx;
    ctx.arc = function (...args) {
      seen.dots++;
      afterArc = true;
      if (this.fillStyle !== "#ffffff") seen.chosen++;
      return arc.apply(this, args);
    };
    ctx.beginPath = function () {
      afterArc = false;
      return beginPath.call(this);
    };
    // Only the handle that rotates closes its circle; the points do not
    ctx.closePath = function () {
      if (afterArc) {
        seen.dots--;
        seen.rotates++;
      }
      afterArc = false;
      return closePath.call(this);
    };
    ctx.rect = function (...args) {
      const isThePaper = args[2] !== args[3];
      if (!isThePaper) seen.corners++;
      return rect.apply(this, args);
    };
    ctx.strokeRect = function (...args) {
      seen.framed = true;
      return strokeRect.apply(this, args);
    };
    drawing.redraw();
    Object.assign(ctx, { arc, beginPath, closePath, rect, strokeRect });
    return seen;
  };

  const shape = (id: string): ShapeData => {
    const found = shapeOf(drawing, id);
    if (!found) throw new Error(`no shape ${id}`);
    return found;
  };
  const movedBy = (id: string): number[] => {
    const { e, f } = matrixOf(shape(id));
    return [Math.round(e), Math.round(f)];
  };
  const editButton = () => root.querySelector<HTMLButtonElement>(".p2d-edit-points");
  const field = () => root.querySelector<HTMLTextAreaElement>(".p2d-app-stage textarea");
  const selected = () => [...drawing.selection.ids];
  const stage = (): "points" | "whole" | "none" => {
    const { dots, corners } = marks();
    const pressed = editButton()?.getAttribute("aria-pressed") === "true";
    if (dots > 0 !== pressed || (dots > 0 && corners > 0)) {
      throw new Error(`${dots} points, ${corners} corners, and the button is ${pressed}`);
    }
    return dots > 0 ? "points" : corners > 0 ? "whole" : "none";
  };

  return {
    ...parts,
    app,
    drawing,
    fire,
    down,
    press,
    pressSoonAfter,
    pressTwice,
    drag,
    pinch,
    marks,
    shape,
    movedBy,
    editButton,
    field,
    selected,
    stage,
  };
}
