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

/** From `from` seconds to the next frame the picture goes through `stages`; without them it is as it is. */
export interface Frame {
  readonly from: number;
  readonly stages?: readonly Stage[];
}

/** One round of a filter. All frames with stages have stages of the same build, so an SVG can change only the numbers. */
export interface Round {
  readonly frames: readonly Frame[];
  readonly seconds: number;
  /** Goes on again and again while the drawing plays, without an end of its own */
  readonly repeats: boolean;
}

export const stagesAt = ({ frames, seconds, repeats }: Round, time: number) =>
  !repeats && time >= seconds
    ? undefined
    : frames.findLast(({ from }) => from <= time % seconds)?.stages;
