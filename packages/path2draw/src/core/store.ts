import type { SceneShapeChanges } from "./shape-changes.ts";
import type { Patch, Scene, ShapeId } from "./types.ts";

/** What a tool reads and writes. `bindScene` (Yjs) and `createSceneStore` both implement it. */
export interface SceneStore {
  getScene(): Scene;
  /** Write patches. Throws `ValidationError`, and writes nothing, if any patch is invalid. */
  apply(patches: Patch | readonly Patch[]): void;
  /**
   * Add points to a stroke that is being drawn. Returns `false` if the stroke no longer exists.
   * Throws `ValidationError` if the points or pressures are invalid.
   */
  appendPoints(id: ShapeId, points: readonly number[], pressures?: readonly number[]): boolean;
  /** Everything written until `commit()` is one undo step. `cancel()` reverts it and leaves no history. */
  beginStep(): { commit(): void; cancel(): void };
  /**
   * Writes patches as an undo step of their own, also while a step of `beginStep` is open: they
   * are written under that step too, so that its `cancel()` keeps them and its undo leaves them.
   * Throws `ValidationError`, and writes nothing, if any patch is invalid. A store without it
   * gets `apply` instead.
   */
  applyAsOwnStep?(patches: readonly Patch[]): void;
  /**
   * Writes shapes whole (`null` removes one) into the scene, the open step and every scene of the
   * history, without an undo step of its own: undo, redo and `cancel()` keep what it wrote, and
   * `canUndo` and `canRedo` stay as they are. Tells the listeners once if the scene changed.
   */
  writeOutsideHistory(changes: SceneShapeChanges): void;
  /** Returns a function that removes the listener. */
  onChange(listener: () => void): () => void;
}
