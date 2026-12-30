import { drawCommands, type PathTarget } from "./stroke.ts";
import { core } from "./wasm/core.ts";

export type { PathTarget };

/**
 * Parses `d` and calls the standard path methods (`moveTo`, `lineTo`, `quadraticCurveTo`, `bezierCurveTo`, `closePath`).
 * `A` (arc) is converted to cubic Bézier curves of at most 90° each (the receiver is not required to have `ellipse`). Numbers are not rounded.
 * On a grammar error, draws everything before it, same as `new Path2D(d)`. Pairs with `traceStroke`.
 */
export function tracePath(target: PathTarget, d: string): void {
  const { run, putText, numbers } = core();
  run.parse(...putText(d), true);
  drawCommands(target, numbers());
}
