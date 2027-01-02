import { paintedWith } from "../canvas/painted-with.ts";
import type { Shape } from "../core/types.ts";
import type { Code } from "./code.ts";
import { Reader, Writer } from "./codec.ts";

/** What `crates/path2draw-wasm` exports, the parts of `scripts/split-wasm.mjs` too. Each `bytes` is the length of the input in the room */
export interface Exports {
  memory: WebAssembly.Memory;
  room(bytes: number): number;
  answer(): number;
  names(): void;
  open(bytes: number, isFile: boolean, limit: number): number;
  apply(bytes: number, isOwnStep: boolean): number;
  append_points(bytes: number): number;
  begin_step(): number;
  commit_step(step: number): number;
  cancel_step(step: number): number;
  undo(): number;
  redo(): number;
  can_travel(): number;
  write_outside_history(bytes: number): number;
  changes(): void;
  sheet(): void;
  press(isPressed: boolean): void;
  set_draft(bytes: number): void;
  hold_draft(bytes: number): void;
  freeze(bytes: number): void;
  is_hit(bytes: number, x: number, y: number, tolerance: number): number;
  look_at(bytes: number): void;
  topmost_at(x: number, y: number, tolerance: number): number;
  box_around(): void;
  box_of(bytes: number, ofWhat: number): void;
  drawn_path(bytes: number): void;
  pen_line(bytes: number): void;
  read_path(bytes: number): void;
  check_patch(bytes: number): void;
  erase_begin(bytes: number, radius: number, isPart: boolean): void;
  erase_to(x: number, y: number): number;
  erase_show(bytes: number): void;
  erase_end(): void;
  pick(bytes: number, x: number, y: number, tolerance: number): number;
  frames(bytes: number, unitsPerCssPx: number): void;
  grabbed(
    bytes: number,
    x: number,
    y: number,
    range: number,
    unitsPerCssPx: number,
    resize: boolean,
    rotate: boolean,
  ): number;
  press_at(bytes: number, x: number, y: number, tolerance: number, isSecond: boolean): void;
  touched_by(bytes: number, left: number, top: number, right: number, bottom: number): void;
  drag_begin(
    bytes: number,
    handle: number,
    x: number,
    y: number,
    secondX: number,
    secondY: number,
    unitsPerCssPx: number,
  ): number;
  drag_to(x: number, y: number, snaps: boolean): void;
  drag_end(x: number, y: number, snaps: boolean): void;
  drag_cancel(): void;
  update(bytes: number, writes: boolean): number;
  regroup(bytes: number, what: number, a: number, b: number): number;
  shape_ids(bytes: number, onlySelectable: boolean): void;
  points_of(bytes: number, unitsPerCssPx: number): number;
  reshape(
    bytes: number,
    unitsPerCssPx: number,
    how: number,
    at: number,
    a: number,
    b: number,
    c: number,
    d: number,
  ): void;
  nearest(bytes: number, x: number, y: number): number;
  path_of(bytes: number, kind: number, by: number, pixel: number): void;
  points_of_line(bytes: number): void;
  forget_pictures(): void;
  draw(bytes: number): number;
  at_rest(hasShapes: boolean): void;
  set_live(bytes: number): void;
  motions(bytes: number): void;
  play_frame(bytes: number): number;
  learn_colors(bytes: number): void;
  svg(bytes: number): number;
  top_z(): void;
  added_by_press(): void;
  drafted(): void;
  news(): void;
  news_of_press(bytes: number): void;
  news_of(bytes: number): void;
  rescue_room(): number;
  rescue_place(): number;
  rescue_end(): number;
  rescue(number: number, start: number): number;
  __stack_pointer: WebAssembly.Global;
}

/** A shape as the module made it. Its number is that of its id */
export interface Known {
  readonly number: number;
  readonly shape: Shape;
  readonly serial: number;
  /** The shapes are in this order in the scene, as they came into it */
  readonly born: number;
}

/** What a function gives when it needs the colors that only a canvas reads */
const NEEDS_COLORS = 2;
const MOST_RESTARTS = 5;

/** What modules have besides the first one, so that a page loads only what it uses */
const parts = new Set<Code>();

/** Joins a part to the module of each drawing, also of those that are there, once it is needed */
export const usePart = (part: Code): void => {
  parts.add(part);
};

/**
 * A module of one drawing: how data goes in and comes out, and the shapes that have come out.
 *
 * When a function stops halfway, by a bug or because there is no more memory, the module cannot be
 * trusted any more. Its drawing is whole, as a change takes its place at once: it is taken out, and
 * goes into a new module. The error is thrown all the same.
 */
export class DrawingModule {
  /** Calls the module that there is now */
  readonly exports: Exports;
  readonly #code: WebAssembly.Module;
  #now: Exports;
  #joined = new Set<Code>();
  #restarts = 0;
  /** Opens the drawing again in the new module, with these shapes from the lowest. Set once one is open */
  onRestart: ((shapes: readonly Shape[]) => void) | undefined;
  readonly #names: string[] = [];
  readonly #writer: Writer;
  /** By number: the shapes of the drawing, and those that only a draft has */
  #written: Known[] = [];
  #drafted: Known[] = [];
  readonly #serials = new WeakMap<object, number>();

  constructor(module: WebAssembly.Module) {
    this.#code = module;
    this.#now = this.#instance();
    this.exports = new Proxy({} as Record<string, unknown>, {
      get: (known, name: string) => {
        known[name] ??= this.#calling(name as keyof Exports);
        return known[name];
      },
    }) as unknown as Exports;
    this.exports.names();
    const names = this.answer();
    for (let i = names.count(); i > 0; i--) this.#names.push(names.text());
    this.#writer = new Writer(this.#names);
  }

  /** Calls again with the colors that only a canvas reads, when there are such */
  callWithColors(send: (to: Writer) => void, call: (bytes: number) => number): number {
    const code = call(this.send(send));
    if (code !== NEEDS_COLORS) return code;
    const from = this.answer();
    const colors = Array.from({ length: from.count() }, () => from.text());
    const learned = this.send((to) => {
      to.count(colors.length);
      for (const css of colors) {
        to.text(css);
        for (const part of paintedWith(css)) to.number(part);
      }
    });
    this.exports.learn_colors(learned);
    return call(this.send(send));
  }

  #instance(): Exports {
    return new WebAssembly.Instance(this.#code).exports as unknown as Exports;
  }

  /** Joins the parts that the page uses by now */
  joinParts(): void {
    for (const part of parts) {
      if (this.#joined.has(part)) continue;
      const { exports } = new WebAssembly.Instance(part(), { p: { ...this.#now } });
      this.#now = { ...this.#now, ...exports };
      this.#joined.add(part);
    }
  }

  #calling(name: keyof Exports): unknown {
    return (...given: number[]): unknown => {
      if (!(name in this.#now)) this.joinParts();
      if (!(name in this.#now)) throw new Error(`${name} is in a part that nothing has asked for`);
      try {
        return (this.#now[name] as (...given: number[]) => unknown)(...given);
      } catch (error) {
        this.#restart();
        throw error;
      }
    };
  }

  #restart(): void {
    if (!this.onRestart || this.#restarts === MOST_RESTARTS) return;
    this.#restarts++;
    const shapes = this.#rescued();
    this.#now = this.#instance();
    this.#joined.clear();
    this.#written = [];
    this.#drafted = [];
    this.onRestart(shapes);
  }

  #rescued(): Shape[] {
    const stopped = this.#now;
    // What the function that stopped had on the stack is still there
    const { __stack_pointer: stack } = this.#instance();
    stopped.__stack_pointer.value = stack.value;
    const room = stopped.rescue_room();
    const place = new Uint8Array(stopped.memory.buffer, stopped.rescue_place(), room);
    const all: { born: number; shape: Shape }[] = [];
    for (let number = 0; number < stopped.rescue_end(); number++) {
      const length = stopped.rescue(number, 0);
      if (length === 0) continue;
      const bytes = new Uint8Array(length);
      for (let start = 0; start < length; start += room) {
        if (start > 0) stopped.rescue(number, start);
        bytes.set(place.subarray(0, Math.min(room, length - start)), start);
      }
      const from = new Reader(bytes, this.#names);
      all.push({ born: from.number(), shape: from.object() as unknown as Shape });
    }
    return all.sort((a, b) => a.born - b.born).map(({ shape }) => shape);
  }

  /** What the last call answers. It is good until the next one */
  answer(): Reader {
    const { buffer } = this.#now.memory;
    const [start, length] = new Uint32Array(buffer, this.exports.answer(), 2);
    return new Reader(new Uint8Array(buffer, start, length), this.#names);
  }

  /** Puts what `work` writes in the room, and gives its length */
  send(work: (writer: Writer) => void): number {
    const bytes = this.#writer.bytesOf(work);
    const at = this.exports.room(bytes.length);
    new Uint8Array(this.#now.memory.buffer, at, bytes.length).set(bytes);
    return bytes.length;
  }

  /** Reads a shape that the module answers, whose value is there only when it is new here */
  readShape(from: Reader): Known {
    const number = from.count();
    const [serial, born] = [from.number(), from.number()];
    const flags = from.byte();
    const to = flags & 2 ? this.#drafted : this.#written;
    if (!(flags & 1)) return to[number] as Known;
    const before = this.#written[number]?.shape;
    const shape = from.object(before) as unknown as Shape;
    return this.#keep(to, { number, shape, serial, born });
  }

  #keep(to: Known[], known: Known): Known {
    to[known.number] = known;
    if (to === this.#written) this.#serials.set(known.shape, known.serial);
    return known;
  }

  /** Keeps a shape that was given, as the one that the module made of it */
  adopt(number: number, shape: Shape): void {
    const serial = number + 1;
    this.#keep(this.#written, { number, shape, serial, born: serial });
  }

  /** The shape that `readShape` gave last with this number */
  shapeAt(number: number, isDraft: boolean): Shape {
    return ((isDraft ? this.#drafted : this.#written)[number] as Known).shape;
  }

  /** Whether a point hits a shape, which need not be one of the drawing */
  isHit(shape: Shape, x: number, y: number, tolerance: number): boolean {
    const bytes = this.send((to) => to.object(shape));
    return this.exports.is_hit(bytes, x, y, tolerance) !== 0;
  }

  serialOf(shape: Shape): number | undefined {
    return this.#serials.get(shape);
  }
}
