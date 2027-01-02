import type { Shape } from "../core/types.ts";
import { Reader, Writer } from "./codec.ts";

/** What `crates/path2draw-wasm` exports. Each `bytes` is the length of the input in the room */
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
  freeze(bytes: number): void;
  forget_pictures(): void;
  draw(bytes: number): number;
}

/** A shape as the module made it. Its number is that of its id */
export interface Known {
  readonly number: number;
  readonly shape: Shape;
  readonly serial: number;
  /** The shapes are in this order in the scene, as they came into it */
  readonly born: number;
}

/** A module of one drawing: how data goes in and comes out, and the shapes that have come out */
export class DrawingModule {
  readonly exports: Exports;
  readonly #names: string[] = [];
  readonly #writer: Writer;
  readonly #shapes: Known[] = [];
  readonly #serials = new WeakMap<object, number>();

  constructor(module: WebAssembly.Module) {
    this.exports = new WebAssembly.Instance(module).exports as unknown as Exports;
    this.exports.names();
    const names = this.answer();
    for (let i = names.count(); i > 0; i--) this.#names.push(names.text());
    this.#writer = new Writer(this.#names);
  }

  /** What the last call answers. It is good until the next one */
  answer(): Reader {
    const { buffer } = this.exports.memory;
    const [start, length] = new Uint32Array(buffer, this.exports.answer(), 2);
    return new Reader(new Uint8Array(buffer, start, length), this.#names);
  }

  /** Puts what `work` writes in the room, and gives its length */
  send(work: (writer: Writer) => void): number {
    const bytes = this.#writer.bytesOf(work);
    const at = this.exports.room(bytes.length);
    new Uint8Array(this.exports.memory.buffer, at, bytes.length).set(bytes);
    return bytes.length;
  }

  /** Reads a shape that the module answers, whose value is there only when it is new here */
  readShape(from: Reader): Known {
    const number = from.count();
    const [serial, born] = [from.number(), from.number()];
    const before = this.#shapes[number];
    if (!from.byte()) return before as Known;
    const shape = from.object(before?.shape) as unknown as Shape;
    const known = { number, shape, serial, born };
    this.#shapes[number] = known;
    this.#serials.set(shape, serial);
    return known;
  }

  /** The shape that `readShape` gave last with this number */
  shapeAt(number: number): Shape {
    return (this.#shapes[number] as Known).shape;
  }

  serialOf(shape: Shape): number | undefined {
    return this.#serials.get(shape);
  }
}
