import type { Command } from "../commands.ts";
import { bytes } from "./bytes.ts";
import { type Loaded, load } from "./load.ts";

interface Exports {
  parse(address: number, length: number, withoutArcs: boolean): number;
  geometry(address: number, length: number, how: number): number;
  boxes(address: number, count: number, moved: boolean): void;
  serialize(address: number, length: number, precision: number): void;
  relative(address: number, length: number): void;
  transform(address: number, length: number): void;
  bounds(address: number, length: number): void;
  stroke(address: number, length: number, how: number, ratio: number): void;
  fitted(address: number, length: number, tolerance: number): void;
  fit(address: number, length: number, tolerance: number, reach: number): void;
  arc(address: number, turn: number): void;
  join(address: number): void;
  nearest(address: number, length: number, x: number, y: number): number;
  path_chains(address: number, length: number): void;
  stroke_chains(address: number, length: number): void;
  cut(address: number, length: number, x: number, y: number, radius: number): number;
  chains_points(address: number, length: number): void;
  chains_data(address: number, length: number): void;
  chains_flat(address: number, length: number): number;
}

let loaded: Loaded<Exports> | undefined;

export function core(): Loaded<Exports> {
  loaded ??= load<Exports>(bytes);
  return loaded;
}

const TYPES = "MLQCAZ";
const COUNTS = [2, 2, 4, 6, 7, 0];

export function flatten(commands: readonly (readonly [string, ...number[]])[]): number[] {
  const flat: number[] = [];
  for (const [type, ...numbers] of commands) flat.push(TYPES.indexOf(type), ...numbers);
  return flat;
}

export function eachCommand(
  flat: ArrayLike<number>,
  each: (type: string, numbers: number[]) => void,
): void {
  for (let i = 0; i < flat.length; ) {
    const code = flat[i++] as number;
    const numbers: number[] = [];
    for (const end = i + (COUNTS[code] as number); i < end; i++) numbers.push(flat[i] as number);
    each(TYPES[code] as string, numbers);
  }
}

export function unflatten(flat: ArrayLike<number>): Command[] {
  const commands: Command[] = [];
  eachCommand(flat, (type, numbers) => {
    commands.push([type, ...numbers] as unknown as Command);
  });
  return commands;
}
