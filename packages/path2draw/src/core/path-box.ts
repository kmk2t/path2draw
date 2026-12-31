import { type Bounds, commandsBounds } from "./bounds.ts";
import { type PathParseError, parsePathData } from "./parse.ts";
import type { PathShape, Shape } from "./types.ts";

type Box = Readonly<Bounds> | null;

export function readPath(d: string): { error: PathParseError | null; box: Box } {
  const { commands, error } = parsePathData(d);
  return { error, box: commandsBounds(commands) };
}

// By the shape, not by the text of its path, so that a box is freed with its shape
const known = new WeakMap<Shape, Box>();

/** The box of the curve itself, before `transform`. null if there are no drawing commands. */
export function pathBox(shape: PathShape): Box {
  let box = known.get(shape);
  if (box === undefined) {
    box = readPath(shape.d).box;
    known.set(shape, box);
  }
  return box;
}

export function setPathBox(shape: PathShape, box: Box): void {
  known.set(shape, box);
}

/** A changed shape is a new object: when its path is the same, it takes over the box without reading the path again. */
export function passPathBox(from: Shape | undefined, to: Shape): void {
  if (from?.type !== "path" || to.type !== "path" || from.d !== to.d) return;
  const box = known.get(from);
  if (box !== undefined) known.set(to, box);
}
