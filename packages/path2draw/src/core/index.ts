export type { Bounds } from "./bounds.ts";
export type { Command } from "./commands.ts";
export { compareZ, isValidZ, zBetween } from "./fractional.ts";
export { newShapeId } from "./id.ts";
export {
  createSceneStore,
  type MemorySceneStore,
  type SceneStoreOptions,
} from "./memory-store.ts";
export { applyPatch, applyPatches, editScene, sortedShapes, tryApplyPatch } from "./patch.ts";
export { PathData, type PathDataOptions } from "./path-data.ts";
export { type RenderToSVGOptions, renderToSVG } from "./render-svg.ts";
export {
  type Issue,
  type Result,
  unwrap,
  ValidationError,
} from "./result.ts";
export type { SceneStore } from "./store.ts";
export {
  type Point,
  type Smoother,
  type StrokeToPathDataOptions,
  strokeToPathData,
} from "./stroke.ts";
export { topShape, topZ } from "./top-z.ts";
export type {
  Matrix,
  Patch,
  PathShape,
  Scene,
  Shape,
  ShapeBase,
  ShapeId,
  ShapeImage,
  ShapeMotion,
  ShapeProps,
  ShapeText,
  StrokeShape,
  Style,
} from "./types.ts";
export { validatePatch, validateScene, validateShape } from "./validate.ts";
