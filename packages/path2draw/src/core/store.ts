import type { ShapeChanges } from "./shape-changes.ts";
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
  writeOutsideHistory(changes: ShapeChanges): void;
  /** Returns a function that removes the listener. */
  onChange(listener: () => void): () => void;
}
