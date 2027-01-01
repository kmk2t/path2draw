import { idOf } from "../core/groups.ts";
import { IDENTITY, invert, multiply, scaleOf } from "../core/matrix.ts";
import { type MorphPair, morphPairsIn } from "../core/morph-pairs.ts";
import type { PathShape, Scene, Shape, Style } from "../core/types.ts";
import { shapeGeometry } from "../pointer/internals.ts";
import type { MorphInPlace } from "./look.ts";

/** The lower shape with the whole morph in its own motion: the form and the look of the upper one in its units. */
function inOneShape({ path, lower, upper, motion }: MorphPair): Shape {
  const group = idOf(path);
  const toLower = invert(lower.transform ?? IDENTITY);
  const between = toLower && multiply(toLower, upper.transform ?? IDENTITY);
  const form = between && shapeGeometry({ ...upper, transform: between });
  const { [group]: _morph, ...groupMotions } = { ...upper.groupMotions, ...lower.groupMotions };
  const { motion: _own, ...still } = lower;
  const groupFilters = { ...upper.groupFilters, ...lower.groupFilters };
  const shape: PathShape = { ...still, groupMotions, groupFilters };
  if (!form) return shape;
  const { lineWidth = 1 } = upper.style;
  const style: Style = { ...upper.style, lineWidth: lineWidth * scaleOf(between) };
  const inPlace: MorphInPlace = { ...motion, d: form.d, style, group };
  return { ...shape, motion: inPlace };
}

const known = new WeakMap<Scene["shapes"], Scene["shapes"]>();

/**
 * The scene that plays: each morph of a group is that of its lower shape, and the upper one is not
 * there. The motions of the two shapes themselves do not play.
 */
export function inPlace<S extends Pick<Scene, "shapes">>(scene: S): S {
  const pairs = morphPairsIn(scene.shapes);
  if (!pairs.length) return scene;
  let shapes = known.get(scene.shapes);
  if (!shapes) {
    const all = { ...scene.shapes };
    for (const pair of pairs) {
      all[pair.lower.id] = inOneShape(pair);
      delete all[pair.upper.id];
    }
    shapes = all;
    known.set(scene.shapes, shapes);
  }
  return { ...scene, shapes };
}

const heldWithThem = new WeakMap<readonly string[], readonly string[]>();

/** The ids with the lower shape of each morph whose upper one is there: that is the one which plays. */
export function heldInPlace(
  scene: Pick<Scene, "shapes">,
  held: readonly string[],
): readonly string[] {
  const lower = morphPairsIn(scene.shapes).flatMap((pair) =>
    held.includes(pair.upper.id) && !held.includes(pair.lower.id) ? pair.lower.id : [],
  );
  if (!lower.length) return held;
  const before = heldWithThem.get(held);
  if (before?.length === held.length + lower.length) return before;
  const all = [...held, ...lower];
  heldWithThem.set(held, all);
  return all;
}
