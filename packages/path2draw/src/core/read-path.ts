import { type Bounds, commandsBounds } from "./bounds.ts";
import { type PathParseError, parsePathData } from "./parse.ts";

export interface ReadPath {
  readonly error: PathParseError | null;
  /** The box of the curve itself. null if there are no drawing commands. */
  readonly box: Readonly<Bounds> | null;
}

const MOST_CHARACTERS = 8_000_000;

let recent = new Map<string, ReadPath>();
let older = new Map<string, ReadPath>();
let charactersInRecent = 0;

/**
 * The error and the box of path data. The answer is kept by the text, for the paths read last
 * (up to `MOST_CHARACTERS` in all): a shape that is moved is a new object with the same `d`.
 */
export function readPath(d: string): ReadPath {
  const known = recent.get(d) ?? older.get(d);
  if (known) return known;
  const { commands, error } = parsePathData(d);
  const read = { error, box: commandsBounds(commands) };
  if (charactersInRecent + d.length > MOST_CHARACTERS / 2) {
    older = recent;
    recent = new Map();
    charactersInRecent = 0;
  }
  recent.set(d, read);
  charactersInRecent += d.length;
  return read;
}
