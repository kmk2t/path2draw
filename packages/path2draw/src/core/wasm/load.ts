interface Common {
  readonly memory: WebAssembly.Memory;
  out(): number;
  reserve(bytes: number): number;
}

type Input = [address: number, length: number];

export interface Loaded<Exports> {
  readonly run: Exports;
  putText(d: string, before?: readonly number[]): Input;
  putNumbers(list: ArrayLike<number>, before?: readonly number[]): Input;
  text(): string;
  numbers(): Float64Array;
  extra(): number;
  box(): [number, number, number, number] | null;
}

function instance(source: string, imports: WebAssembly.Imports): WebAssembly.Exports {
  try {
    const module = new WebAssembly.Module(Uint8Array.from(source, (c) => c.charCodeAt(0)));
    return new WebAssembly.Instance(module, imports).exports;
  } catch (cause) {
    throw new Error(
      `path2draw cannot start its WebAssembly module: ${cause}. If the page has a Content Security Policy, add 'wasm-unsafe-eval' to its script-src`,
      { cause },
    );
  }
}

export function load<Exports>(source: string): Loaded<Exports> {
  const { sin, cos, tan, atan2 } = Math;
  const decoder = new TextDecoder();
  const ascii = (address: number, length: number): string =>
    decoder.decode(new Uint8Array(memory.buffer, address, length));
  const write = (text: string, address: number): number => {
    const to = new Uint8Array(memory.buffer, address, text.length);
    for (let i = 0; i < text.length; i++) to[i] = Math.min(text.charCodeAt(i), 255);
    return text.length;
  };
  const encoder = new TextEncoder();
  const writePath = (d: string, address: number): number => {
    const { read } = encoder.encodeInto(d, new Uint8Array(memory.buffer, address, d.length));
    // A character that is not ASCII takes more room than it has, and is an error in path data
    return read === d.length ? read : write(d, address);
  };
  const m = {
    sin,
    cos,
    tan,
    atan2,
    write: (n: number, precision: number, address: number) =>
      write(String(Number(n.toFixed(precision))), address),
    read: (address: number, length: number) => Number(ascii(address, length)),
  };
  const run = instance(source, { m }) as unknown as Exports & Common;
  const { memory } = run;
  const out = run.out();
  const result = (i: number): number => new Uint32Array(memory.buffer, out, 3)[i] as number;
  const room = (bytes: number, before: readonly number[]): number => {
    const address = run.reserve(before.length * 8 + bytes);
    new Float64Array(memory.buffer, address, before.length).set(before);
    return address;
  };
  return {
    run,
    putText(d, before = []) {
      const address = room(d.length, before);
      return [address, writePath(d, address + before.length * 8)];
    },
    putNumbers(list, before = []) {
      const address = room(list.length * 8, before);
      new Float64Array(memory.buffer, address + before.length * 8, list.length).set(list);
      return [address, list.length];
    },
    text: () => ascii(result(0), result(1)),
    numbers: () => new Float64Array(memory.buffer, result(0), result(1)).slice(),
    extra: () => result(2),
    box: () =>
      result(2)
        ? ([...new Float64Array(memory.buffer, result(2), 4)] as [number, number, number, number])
        : null,
  };
}
