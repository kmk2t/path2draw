import type { Command } from "./commands.ts";
import { core, flatten } from "./wasm/core.ts";

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function givenBounds(): Bounds | null {
  const box = core().box();
  if (!box) return null;
  const [x, y, width, height] = box;
  return { x, y, width, height };
}

/** The bounding box of a command list (the curve itself, not the control points). null if there are no drawing commands. */
export function commandsBounds(commands: readonly Command[]): Bounds | null {
  const { run, putNumbers } = core();
  run.bounds(...putNumbers(flatten(commands)));
  return givenBounds();
}
