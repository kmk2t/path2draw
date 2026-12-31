import { type Bounds, givenBounds } from "./bounds.ts";
import { IDENTITY, type Matrix } from "./matrix.ts";
import { core } from "./wasm/core.ts";

interface Known {
  readonly isWhole: boolean;
  readonly box: Bounds | null;
}

const MOST_CHARACTERS = 8_000_000;

let recent = new Map<string, Known>();
let before = new Map<string, Known>();
let characters = 0;

function known(d: string): Known | undefined {
  return recent.get(d) ?? before.get(d);
}

/** Keeps from half to all of `MOST_CHARACTERS`, the paths kept last */
function keep(d: string, of: Known): Known {
  if (characters > MOST_CHARACTERS / 2) {
    before = recent;
    recent = new Map();
    characters = 0;
  }
  recent.set(d, of);
  characters += d.length;
  return of;
}

const AT_ONCE = 1000;
const NUMBERS_OF_EACH = 5;

function boxesOf(ds: readonly string[], transforms?: readonly (Matrix | undefined)[]): Known[] {
  const all: Known[] = [];
  for (let from = 0; from < ds.length; from += AT_ONCE) {
    const some = ds.slice(from, from + AT_ONCE);
    const matrices = transforms
      ?.slice(from, from + AT_ONCE)
      .flatMap((matrix) => (matrix ? [1, ...matrix] : [0, ...IDENTITY]));
    const { run, putText, numbers } = core();
    const lengths = some.map((d) => d.length);
    const [address] = putText(some.join(""), [...lengths, ...(matrices ?? [])]);
    run.boxes(address, some.length, !!matrices);
    const flat = numbers();
    for (let i = 0; i < flat.length; i += NUMBERS_OF_EACH) {
      const [code, x, y, width, height] = flat.subarray(i, i + NUMBERS_OF_EACH) as unknown as [
        number,
        number,
        number,
        number,
        number,
      ];
      all.push({ isWhole: !code, box: Number.isNaN(width) ? null : { x, y, width, height } });
    }
  }
  return all;
}

/** Reads the paths that are not known yet, all of them in one call */
export function readPaths(ds: Iterable<string>): void {
  const unknown = [...new Set(ds)].filter((d) => !known(d));
  boxesOf(unknown).forEach((of, i) => {
    keep(unknown[i] as string, of);
  });
}

function knownOrRead(d: string): Known {
  const of = known(d);
  if (of) return of;
  const { run, putText } = core();
  const isWhole = !!run.geometry(...putText(d, IDENTITY), 0);
  return keep(d, { isWhole, box: givenBounds() });
}

/** Whether the path data has no error */
export const isWholePath = (d: string): boolean => knownOrRead(d).isWhole;

/** The box of the curve itself, before a `transform` */
export const pathBox = (d: string): Bounds | null => knownOrRead(d).box;

/** The box of each path after its `transform`, all of them in one call */
export function movedPathBoxes(
  shapes: readonly { readonly d: string; readonly transform?: Matrix }[],
): (Bounds | null)[] {
  return boxesOf(
    shapes.map(({ d }) => d),
    shapes.map(({ transform }) => transform),
  ).map(({ box }) => box);
}
