import type { PathStyle, TraceImageOptions } from "../publicInterface.ts";
import { letPageWork, WORK_MS } from "../trace/pauses.ts";

export interface Pixels {
  readonly width: number;
  readonly height: number;
  /** Red, green, blue and alpha of each, row by row */
  readonly data: Uint8ClampedArray;
}

/** A part of the picture that one can see through, and where its top left corner was */
export interface Cutout extends Pixels {
  readonly left: number;
  readonly top: number;
}

/** Shapes with the same `group` belong together */
export interface TracedShape {
  readonly d: string;
  readonly style: PathStyle;
  readonly group?: number;
}

export interface TracerOptions {
  readonly method: Exclude<NonNullable<TraceImageOptions["method"]>, "cutout">;
  readonly colors: number;
  readonly detail: number;
  /** How much larger the shapes are than the pixels */
  readonly scale: number;
}

/** What `crates/path2draw-trace-wasm` exports */
interface Exports {
  memory: WebAssembly.Memory;
  room(bytes: number): number;
  begin(
    width: number,
    height: number,
    method: number,
    colors: number,
    detail: number,
    scale: number,
  ): void;
  begin_cutout(width: number, height: number): void;
  step(): number;
  answer(): number;
}

const METHODS = ["areas", "photo", "lineart"] as const;

class Reader {
  readonly #bytes: Uint8Array;
  readonly #view: DataView;
  readonly #decoder = new TextDecoder();
  #at = 0;

  constructor(bytes: Uint8Array) {
    this.#bytes = bytes;
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  }

  count(): number {
    this.#at += 4;
    return this.#view.getUint32(this.#at - 4, true);
  }

  number(): number {
    this.#at += 8;
    return this.#view.getFloat64(this.#at - 8, true);
  }

  bytes(length: number): Uint8Array {
    this.#at += length;
    return this.#bytes.subarray(this.#at - length, this.#at);
  }

  text(): string {
    return this.#decoder.decode(this.bytes(this.count()));
  }

  /** As many as the count that comes next */
  list<T>(one: () => T): T[] {
    return Array.from({ length: this.count() }, one);
  }
}

function shapeIn(from: Reader): TracedShape {
  const hex = Array.from(from.bytes(3), (byte) => byte.toString(16).padStart(2, "0"));
  const color = `#${hex.join("")}`;
  const lineWidth = from.number();
  const group = from.count();
  const d = from.text();
  const style = lineWidth
    ? ({ strokeStyle: color, lineWidth, lineCap: "round", lineJoin: "round" } as const)
    : { fillStyle: color };
  return group ? { d, style, group: group - 1 } : { d, style };
}

function cutoutIn(from: Reader): Cutout {
  const [left, top] = [from.count(), from.count()];
  const [width, height] = [from.count(), from.count()];
  const data = new Uint8ClampedArray(from.bytes(width * height * 4));
  return { left, top, width, height, data };
}

/** One picture has a module of its own, and all its memory goes with it */
async function answerOf(
  code: WebAssembly.Module,
  { data }: Pixels,
  begin: (exports: Exports) => void,
  signal: AbortSignal | undefined,
): Promise<Reader> {
  const exports = (await WebAssembly.instantiate(code)).exports as unknown as Exports;
  const { memory, room, step, answer } = exports;
  const at = room(data.length);
  new Uint8Array(memory.buffer, at, data.length).set(data);
  begin(exports);
  for (;;) {
    signal?.throwIfAborted();
    const since = performance.now();
    do {
      const length = step();
      if (length) return new Reader(new Uint8Array(memory.buffer, answer(), length));
    } while (performance.now() - since < WORK_MS);
    await letPageWork();
  }
}

export async function traceInModule(
  code: WebAssembly.Module,
  pixels: Pixels,
  { method, colors, detail, scale }: TracerOptions,
  signal?: AbortSignal,
): Promise<TracedShape[]> {
  const { width, height } = pixels;
  const begin = (exports: Exports) =>
    exports.begin(width, height, METHODS.indexOf(method), colors, detail, scale);
  const from = await answerOf(code, pixels, begin, signal);
  return from.list(() => shapeIn(from));
}

export async function cutOutInModule(
  code: WebAssembly.Module,
  pixels: Pixels,
  signal?: AbortSignal,
): Promise<Cutout[]> {
  const begin = (exports: Exports) => exports.begin_cutout(pixels.width, pixels.height);
  const from = await answerOf(code, pixels, begin, signal);
  return from.list(() => cutoutIn(from));
}
