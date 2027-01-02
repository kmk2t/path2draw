import type { Bounds } from "../core/bounds.ts";
import type { Matrix } from "../core/matrix.ts";
import type { Shape } from "../core/types.ts";
import type { PartOfShape } from "../pointer/internals.ts";
import type { PlacedStage } from "./stages.ts";

/** A shape at a time */
export interface Leaf {
  /** In the form that it has then */
  readonly shape: Shape;
  /** Goes before the transform of the shape */
  readonly matrix: Matrix;
  /** What a pen has drawn of it. Without it, the whole shape is there */
  readonly part?: PartOfShape | undefined;
  readonly inside?: undefined;
}

/** What is drawn at a time, from the lowest: a shape, or what is done to several ones as one picture. */
export type Node =
  | Leaf
  | {
      readonly opacity: number;
      readonly box: Bounds;
      readonly inside: readonly Node[];
      readonly stages?: undefined;
    }
  | {
      readonly stages: readonly PlacedStage[];
      /** There are stages in what is inside too */
      readonly isTwice: boolean;
      readonly inside: readonly Node[];
    };
