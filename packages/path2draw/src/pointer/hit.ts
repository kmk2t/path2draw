import type { Shape } from "../core/types.ts";

export interface HitTester {
  /** Whether a point hits the fill or the line of a shape, which need not be one of the drawing. `tolerance` is added to each side of it */
  test(shape: Shape, x: number, y: number, tolerance?: number): boolean;
  /** The topmost shape of the drawing that is hit, as it is seen now. Those that are hidden, locked or frozen are skipped */
  pick(x: number, y: number, tolerance?: number): Shape | undefined;
}

export const touchable = (shape: Shape): boolean => !shape.hidden && !shape.locked;

/**
 * Whether a tool may change the shape now: `env.touchable` under `draw` (which also leaves out the
 * frozen shapes), {@link touchable} for a tool that is called without it.
 */
export const touchableFor = (
  env: { touchable?(shape: Shape): boolean },
  shape: Shape | undefined,
): shape is Shape => !!shape && (env.touchable ?? touchable)(shape);
