import type { Pixels } from "../trace/ink.ts";
import type { Traced } from "../trace/limits.ts";
import { letPageWork, WORK_MS } from "../trace/pauses.ts";
import type { AreaOptions } from "../trace/trace-areas.ts";

/** What `crates/path2draw-trace-wasm` exports */
interface Exports {
  memory: WebAssembly.Memory;
  room(bytes: number): number;
  begin(
    width: number,
    height: number,
    isPhoto: boolean,
    colors: number,
    detail: number,
    scale: number,
  ): void;
  step(): number;
  answer(): number;
}

type Shape = Pick<Traced, "d" | "style">;

const hex = (bytes: Uint8Array): string =>
  `#${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;

function shapesIn(bytes: Uint8Array): Shape[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const decoder = new TextDecoder();
  let at = 4;
  return Array.from({ length: view.getUint32(0, true) }, () => {
    const color = hex(bytes.subarray(at, at + 3));
    const lineWidth = view.getFloat64(at + 3, true);
    const length = view.getUint32(at + 11, true);
    const d = decoder.decode(bytes.subarray(at + 15, at + 15 + length));
    at += 15 + length;
    const style = lineWidth
      ? ({ strokeStyle: color, lineWidth, lineCap: "round", lineJoin: "round" } as const)
      : { fillStyle: color };
    return { d, style };
  });
}

/** One picture has a module of its own, and all its memory goes with it */
export async function traceInModule(
  code: WebAssembly.Module,
  { data, width, height }: Pixels,
  { isPhoto, colors, detail, scale }: AreaOptions,
  signal?: AbortSignal,
): Promise<Shape[]> {
  const instance = await WebAssembly.instantiate(code);
  const { memory, room, begin, step, answer } = instance.exports as unknown as Exports;
  const at = room(data.length);
  new Uint8Array(memory.buffer, at, data.length).set(data);
  begin(width, height, isPhoto, colors, detail, scale);
  for (;;) {
    signal?.throwIfAborted();
    const since = performance.now();
    do {
      const length = step();
      if (length) return shapesIn(new Uint8Array(memory.buffer, answer(), length));
    } while (performance.now() - since < WORK_MS);
    await letPageWork();
  }
}
