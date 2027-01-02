import { groupsOf, idOf, motionOfGroup, type Path } from "./groups.ts";
import { imageOf } from "./image.ts";
import { sortedShapes } from "./patch.ts";
import type { PathShape, Scene, Shape, ShapeId, ShapeMotion } from "./types.ts";

type Shapes = Scene["shapes"];

/** A group whose lower shape turns into its upper one. */
export interface MorphPair {
  readonly path: Path;
  readonly lower: PathShape;
  readonly upper: PathShape;
  readonly motion: Extract<ShapeMotion, { readonly type: "morph" }>;
}

const isForm = (shape: Shape): shape is PathShape =>
  shape.type === "path" && !shape.text && !imageOf(shape) && !shape.hidden;

const hasAMorph = (shape: Shape): boolean =>
  shape.type === "path" &&
  !!shape.groupMotions &&
  Object.values(shape.groupMotions).some(({ type }) => type === "morph");

function work(shapes: Shapes): MorphPair[] {
  if (!Object.values(shapes).some(hasAMorph)) return [];
  const pairs = new Map<ShapeId, MorphPair>();
  for (const [path, members] of groupsOf(sortedShapes({ shapes }))) {
    const motion = motionOfGroup(members, idOf(path));
    const [lower, upper] = members;
    if (motion?.type !== "morph" || members.length !== 2 || !lower || !upper) continue;
    // Of two groups with the same shapes, the outer one
    if (!isForm(lower) || !isForm(upper) || pairs.has(lower.id)) continue;
    pairs.set(lower.id, { path, lower, upper, motion });
  }
  return [...pairs.values()];
}

const known = new WeakMap<Shapes, readonly MorphPair[]>();

/**
 * The morphs of a drawing. A group with a morph that has not exactly two shapes, or a text, an
 * image or a hidden shape in it, is none: all of it is drawn, as of every group.
 */
export function morphPairsIn(shapes: Shapes): readonly MorphPair[] {
  let pairs = known.get(shapes);
  if (!pairs) {
    pairs = work(shapes);
    known.set(shapes, pairs);
  }
  return pairs;
}

/** The form of a pair that is not the one to see: the upper one, unless it alone is selected */
function otherForm({ lower, upper }: MorphPair, selected: readonly ShapeId[]) {
  const [one, two] = [selected.includes(lower.id), selected.includes(upper.id)];
  const shape = two && !one ? lower : upper;
  return { shape, isFaint: one !== two };
}

const NONE: readonly ShapeId[] = [];

/** The shapes that are not there for a press: of each morph, the form that is not the one to see. */
export const unseenIds = (shapes: Shapes, selected: readonly ShapeId[]): ReadonlySet<ShapeId> =>
  new Set(morphPairsIn(shapes).map((pair) => otherForm(pair, selected).shape.id));

const FAINT = 0.25;
const faintOnes = new WeakMap<Shape, Shape>();

export function faint(shape: PathShape): Shape {
  let one = faintOnes.get(shape);
  if (!one) {
    const { style } = shape;
    one = { ...shape, style: { ...style, globalAlpha: (style.globalAlpha ?? 1) * FAINT } };
    faintOnes.set(shape, one);
  }
  return one;
}

const shownOnes = new WeakMap<Shapes, { selected: readonly ShapeId[]; shapes: Shapes }>();

/**
 * The scene as it is drawn at rest: of each morph only the lower shape. While one of the two alone
 * is selected, that one is there, and the other one is faint.
 */
export function asSeen<S extends Pick<Scene, "shapes">>(
  scene: S,
  selected: readonly ShapeId[] = NONE,
): S {
  const pairs = morphPairsIn(scene.shapes);
  if (!pairs.length) return scene;
  let shown = shownOnes.get(scene.shapes);
  if (shown?.selected !== selected) {
    const shapes = { ...scene.shapes };
    for (const pair of pairs) {
      const { shape, isFaint } = otherForm(pair, selected);
      if (isFaint) shapes[shape.id] = faint(shape);
      else delete shapes[shape.id];
    }
    shown = { selected, shapes };
    shownOnes.set(scene.shapes, shown);
  }
  return { ...scene, shapes: shown.shapes };
}

/** The ids with the other form of each morph that loses the one that is seen. */
export function withOtherForms(shapes: Shapes, ids: Iterable<ShapeId>): ReadonlySet<ShapeId> {
  const all = new Set(ids);
  for (const { lower, upper } of morphPairsIn(shapes)) if (all.has(lower.id)) all.add(upper.id);
  return all;
}
