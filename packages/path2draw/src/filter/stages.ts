import type { Bounds } from "../core/bounds.ts";

/** A copy of the picture so far: moved, in one color, or only a band of it. Lengths are in drawing units. */
export interface Copy {
  /** To the right */
  readonly dx: number;
  /** Painted in this color, and not in its own */
  readonly color?: string;
  readonly opacity?: number;
  /** Only what is this far from the top of the box, and this high. It moves too */
  readonly band?: readonly [top: number, height: number];
}

/** What is done to the picture so far. A kind of filter needs no code for the canvas or the SVG of its own. */
export type Stage =
  /** The copies, each on top of those before it */
  | { readonly copies: readonly Copy[] }
  /** Squares of one color, this wide: an odd number */
  | { readonly blocks: number };

/** A stage, and the box in which the picture is after it */
export interface PlacedStage {
  readonly stage: Stage;
  readonly box: Bounds;
}

/** All a kind of filter knows of the time. */
export interface Moment {
  /** How much of the `amount` there is: above 0, up to 1 */
  readonly strength: number;
  /** The frames since its clock started, and after how many it starts again; no clock where it stands still */
  readonly clock?: { readonly frame: number; readonly frames: number };
}

/**
 * The stages at a moment, and none when the picture is as it is. All that a filter ever gives have the same
 * build, so that an SVG changes only the numbers.
 */
export type Kind = (moment: Moment) => readonly Stage[] | undefined;
