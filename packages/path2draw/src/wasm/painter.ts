import type { AtRest } from "../canvas/blob.ts";
import { type DrawSceneOptions, drawOrdered } from "../canvas/draw.ts";
import { createSurface, type Surface } from "../canvas/surface.ts";
import type { Bounds } from "../core/bounds.ts";
import { IDENTITY, type Matrix } from "../core/matrix.ts";
import type { PathShape, Shape, ShapeId, Style } from "../core/types.ts";
import type { Node } from "../filter/nodes.ts";
import type { Copy, PlacedStage } from "../filter/stages.ts";
import type { LiveMoment, LiveShapes, Playing } from "../pointer/tool.ts";
import type { Reader, Writer } from "./codec.ts";
import type { DrawingModule } from "./module.ts";

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const FORGET = 0;
const ERASE = 1;
const PAINT = 2;
const SHIFT = 3;
const MERGE = 4;
const SHOW = 5;
const DIRECT = 6;
const SCALED = 7;
const AROUND = 8;
const MOVING = 9;
const SWAP = 10;
const SHOW_PARTS = 11;

const FADED = 1;
const FILTERED = 2;
// The bits of any other one, which is a shape
const A_PLACE = 4;
const A_FORM = 8;
const A_PART = 16;

// The places of the pictures
const UNDER = 0;
const OVER = 1;
const TOGETHER = 2;

/** x, y, width and height */
type Box = [number, number, number, number];

function clipTo(ctx: Context, parts: readonly Box[]): void {
  ctx.beginPath();
  for (const part of parts) ctx.rect(...part);
  ctx.clip();
}

/** What moves at a time, or nothing */
export function writeMoment(to: Writer, moment: LiveMoment | undefined): void {
  to.byte(moment ? 1 : 0);
  if (!moment) return;
  to.number(moment.seconds);
  to.texts(moment.held);
}

export interface Frame {
  /** The point (x, y) of the drawing is at the pixel (x * sx + tx, y * sy + ty) */
  readonly at: readonly [sx: number, sy: number, tx: number, ty: number];
  /** The part of the drawing that the canvas shows */
  readonly view: Bounds;
  readonly selected: readonly ShapeId[];
  /** The zoom rests, so nothing is shown scaled */
  readonly isSharp: boolean;
}

/** The form of a morph that is not selected, while the other one is */
function faint(shape: PathShape): PathShape {
  let one = faintOnes.get(shape);
  if (!one) {
    const { style } = shape;
    one = { ...shape, style: { ...style, globalAlpha: (style.globalAlpha ?? 1) * 0.25 } };
    // The same shape again, so that its `Path2D` is known
    faintOnes.set(shape, one);
  }
  return one;
}
const faintOnes = new WeakMap<PathShape, PathShape>();

/** Does on the canvas what the module says: it knows what the canvas and the pictures show */
export class WasmPainter {
  readonly #module: DrawingModule;
  /**
   * The pictures of the shapes under and over those that move, and of those that move together, and
   * one more to shift them
   */
  #pictures: (Surface | undefined)[] = [];
  #spare: Surface | undefined;

  constructor(module: DrawingModule) {
    this.#module = module;
  }

  /** Forgets the pictures, for when something they show has changed (an image has loaded) */
  clear(): void {
    this.#module.exports.forget_pictures();
    this.#free();
  }

  #free(): void {
    for (const surface of [...this.#pictures, this.#spare]) {
      // Safari frees the memory of a canvas late, unless it has no size
      if (surface) surface.canvas.width = surface.canvas.height = 0;
    }
    this.#pictures = [];
    this.#spare = undefined;
  }

  /** Returns whether the shapes are shown scaled, and so not sharp */
  draw(
    ctx: Context,
    frame: Frame,
    options: DrawSceneOptions,
    paintNodes?: LiveShapes["paint"],
  ): boolean {
    const { at, view, selected, isSharp } = frame;
    const { width, height } = ctx.canvas;
    const send = (to: Writer) => {
      for (const n of [width, height, ...at, view.x, view.y, view.width, view.height]) {
        to.number(n);
      }
      to.number(isSharp ? 1 : 0);
      to.texts(selected);
    };
    const isScaled =
      this.#module.callWithColors(send, (bytes) => this.#module.exports.draw(bytes)) !== 0;
    const plan = this.#module.answer();
    for (let i = plan.count(); i > 0; i--) this.#module.readShape(plan);
    for (let i = plan.count(); i > 0; i--) {
      const step = plan.byte();
      if (step === MOVING) {
        const [sx, sy, tx, ty] = [plan.number(), plan.number(), plan.number(), plan.number()];
        const nodes = this.#nodes(plan);
        ctx.save();
        ctx.setTransform(sx, 0, 0, sy, tx, ty);
        paintNodes?.(ctx, nodes, options);
        ctx.restore();
      } else this.#step(ctx, step, plan, options);
    }
    return isScaled;
  }

  /** The part of the drawing that its exports show */
  area(): Bounds {
    this.#module.exports.at_rest(false);
    return this.#area(this.#module.answer());
  }

  #area(from: Reader): Bounds {
    return { x: from.number(), y: from.number(), width: from.number(), height: from.number() };
  }

  /** The drawing as its exports show it, with the shapes from the lowest */
  atRest(): AtRest {
    this.#module.exports.at_rest(true);
    const from = this.#module.answer();
    const box = this.#area(from);
    for (let i = from.count(); i > 0; i--) this.#module.readShape(from);
    return { box, shapes: Array.from({ length: from.count() }, () => this.#shape(from.count())) };
  }

  /** What is drawn while the drawing is played */
  frame({ seconds, loop, only }: Playing, live: LiveMoment | undefined): readonly Node[] {
    const send = (to: Writer) => {
      to.number(seconds);
      to.byte(loop ? 1 : 0);
      to.byte(only === undefined ? 0 : 1);
      if (only !== undefined) to.text(only);
      writeMoment(to, live);
    };
    this.#module.callWithColors(send, (bytes) => this.#module.exports.play_frame(bytes));
    const plan = this.#module.answer();
    for (let i = plan.count(); i > 0; i--) this.#module.readShape(plan);
    return this.#nodes(plan);
  }

  #shape(code: number): Shape {
    const shape = this.#module.shapeAt(code >>> 2, (code & 2) !== 0);
    return code & 1 ? faint(shape as PathShape) : shape;
  }

  #nodes(from: Reader): Node[] {
    const list = <T>(read: () => T) => Array.from({ length: from.count() }, read);
    const box = (): Bounds => this.#area(from);
    const part = () => ({ d: from.text(), clip: list(box) });
    const copy = (): Copy => {
      const [dx, opacity, color] = [from.number(), from.number(), from.text()];
      const band = from.byte() ? ([from.number(), from.number()] as const) : undefined;
      return { dx, opacity, ...(color && { color }), ...(band && { band }) };
    };
    const stage = (): PlacedStage => {
      const blocks = from.number();
      return { stage: blocks ? { blocks } : { copies: list(copy) }, box: box() };
    };
    const shape = (has: number): Node => {
      let shape = this.#shape(from.count());
      const number = () => from.number();
      const matrix: Matrix =
        has & A_PLACE ? [number(), number(), number(), number(), number(), number()] : IDENTITY;
      if (has & A_FORM) {
        const d = from.text();
        const style = from.value() as Style | undefined;
        shape = { ...(shape as PathShape), d, ...(style && { style }) };
      }
      return { shape, matrix, part: has & A_PART ? part() : undefined };
    };
    return list((): Node => {
      const kind = from.byte();
      if (kind === FADED) {
        return { opacity: from.number(), box: box(), inside: this.#nodes(from) };
      }
      if (kind !== FILTERED) return shape(kind);
      const isTwice = from.byte() !== 0;
      return { isTwice, stages: list(stage), inside: this.#nodes(from) };
    });
  }

  #step(ctx: Context, step: number, plan: Reader, options: DrawSceneOptions): void {
    const { width, height } = ctx.canvas;
    switch (step) {
      case FORGET:
        this.#free();
        break;
      case ERASE: {
        const picture = this.#pictures[plan.byte()];
        if (picture) this.#erase(picture.ctx);
        break;
      }
      case PAINT: {
        const on = plan.byte();
        const isAnew = plan.byte() !== 0;
        this.#pictures[on] ??= this.#newSurface(width, height);
        const to = this.#pictures[on].ctx;
        const parts = this.#parts(plan);
        to.resetTransform();
        if (isAnew) for (const part of parts) to.clearRect(...part);
        this.#paint(to, plan, options, parts);
        break;
      }
      case SHIFT: {
        const which = plan.byte();
        const by = [plan.number(), plan.number()] as const;
        const before = this.#pictures[which];
        // Nothing was painted on it yet
        if (!before) break;
        const after = this.#spare ?? this.#newSurface(width, height);
        this.#erase(after.ctx);
        after.ctx.drawImage(before.canvas, ...by);
        this.#pictures[which] = after;
        this.#spare = before;
        break;
      }
      case MERGE:
        this.#pictures[UNDER] ??= this.#newSurface(width, height);
        this.#show(this.#pictures[UNDER].ctx, plan.byte());
        break;
      case SWAP: {
        const [under, , together] = this.#pictures;
        this.#pictures[UNDER] = together;
        this.#pictures[TOGETHER] = under;
        break;
      }
      case SHOW:
        this.#show(ctx, plan.byte(), [plan.number(), plan.number()]);
        break;
      case SHOW_PARTS:
        ctx.save();
        ctx.resetTransform();
        clipTo(ctx, this.#parts(plan));
        this.#show(ctx, UNDER);
        ctx.restore();
        break;
      case DIRECT:
        this.#paint(ctx, plan, options);
        break;
      case SCALED: {
        const has = [plan.byte(), plan.byte()];
        const to: Box = [plan.number(), plan.number(), plan.number(), plan.number()];
        ctx.save();
        ctx.resetTransform();
        clipTo(ctx, [this.#box(plan)]);
        for (const which of [UNDER, OVER]) {
          const picture = has[which] && this.#pictures[which];
          if (picture) ctx.drawImage(picture.canvas, ...to);
        }
        ctx.restore();
        break;
      }
      case AROUND:
        this.#paint(ctx, plan, options, this.#parts(plan));
        break;
    }
  }

  #newSurface(width: number, height: number): Surface {
    const surface = createSurface(width, height);
    // The browser can drop what a canvas in the background holds
    surface.canvas.addEventListener("contextrestored", () => this.clear());
    return surface;
  }

  #erase(ctx: Context): void {
    ctx.resetTransform();
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  #show(ctx: Context, which: number, by: readonly [number, number] = [0, 0]): void {
    const picture = this.#pictures[which];
    if (!picture) return;
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(picture.canvas, ...by);
    ctx.restore();
  }

  #box(plan: Reader): Box {
    const [left, top, right, bottom] = [plan.number(), plan.number(), plan.number(), plan.number()];
    return [left, top, right - left, bottom - top];
  }

  #parts(plan: Reader): Box[] {
    return Array.from({ length: plan.count() }, () => this.#box(plan));
  }

  /** Paints shapes over what is there, in `parts` only when they are given */
  #paint(ctx: Context, plan: Reader, options: DrawSceneOptions, parts?: readonly Box[]): void {
    const [sx, sy, tx, ty] = [plan.number(), plan.number(), plan.number(), plan.number()];
    const shapes = Array.from({ length: plan.count() }, () => this.#shape(plan.count()));
    ctx.save();
    if (parts) {
      ctx.resetTransform();
      clipTo(ctx, parts);
    }
    ctx.setTransform(sx, 0, 0, sy, tx, ty);
    drawOrdered(ctx, shapes, options);
    ctx.restore();
  }
}
