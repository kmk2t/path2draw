import type { Command } from "./commands.ts";
import { core, unflatten } from "./wasm/core.ts";

export interface PathParseError {
  /** Position within `d` (0-based) */
  index: number;
  message: string;
}

export interface PathParseResult {
  /** The normalized command list. If there is an error, only the complete commands before it */
  commands: Command[];
  error: PathParseError | null;
}

const MESSAGES = [
  "",
  "path data must start with M or m",
  "not a command letter: ",
  "A flags must be 0 or 1",
  "a number is required",
  "a number is required after the comma",
];
const NOT_A_LETTER = 2;

function read(d: string): PathParseError | null {
  const { run, putText, extra } = core();
  const code = run.parse(...putText(d), false);
  if (!code) return null;
  const index = extra();
  return { index, message: `${MESSAGES[code]}${code === NOT_A_LETTER ? d[index] : ""}` };
}

/**
 * Reads SVG 1.1 path data and normalizes it to a list of absolute commands (M L Q C A Z).
 *
 * - Relative commands become absolute, `H` `V` become `L`, and `S` `T` become `C` `Q` (with the reflected control point)
 * - Reads implicit repetition of the same command (`L 1 2 3 4`), pairs after `M` (treated as `L`), packed flags (`a1 1 0 00.5.5`),
 *   comma separators, and multiple subpaths
 * - `A` becomes `L` if its radius is 0 and is omitted if its endpoint equals the current point (per the SVG spec). Radii are made absolute values
 * - On a grammar error, keeps everything up to that point and stops, same as browser Path2D / SVG rendering (returns the position in `error`)
 */
export function parsePathData(d: string): PathParseResult {
  const error = read(d);
  const flat = core().numbers();
  let commands: Command[] | undefined;
  return {
    get commands() {
      commands ??= unflatten(flat);
      return commands;
    },
    error,
  };
}
