import type { GroupFilters, GroupMotions } from "../core/groups.ts";
import type { Issue } from "../core/result.ts";
import type { Patch, PathShape, ShapeFilter, ShapeId, ShapeMotion } from "../core/types.ts";

type OfAShape = Pick<PathShape, "d" | "transform" | "style" | "text" | "image" | "groups">;

/** A shape as `drawing.update` takes it, checked as far as that needs no drawing. `null` removes */
export interface Item extends Partial<OfAShape> {
  readonly id?: string | undefined;
  readonly z?: string | { readonly above: string } | { readonly below: string };
  /** Comes after the transform of the shape */
  readonly transformBy?: PathShape["transform"];
  readonly hidden?: boolean;
  readonly locked?: boolean;
  readonly motion?: ShapeMotion | null;
  readonly filter?: readonly ShapeFilter[] | null;
  readonly groupMotions?: GroupMotions;
  readonly groupFilters?: GroupFilters;
}

/** What is to be written, and the ids of what the caller asks for */
export interface Rewritten {
  readonly ids: readonly ShapeId[];
  readonly patches: readonly Patch[];
}

/** Why the item at a place cannot be written */
export interface Refused {
  readonly at: number;
  /**
   * `path`: a new shape has none. `group`: a group has no property `name`. `target`: no shape has the
   * id `name`, which it has to be above or below. `invalid`: see `issues`
   */
  readonly fault: "path" | "group" | "target" | "invalid";
  readonly name?: string;
  readonly issues?: readonly Issue[];
}
