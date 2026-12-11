import { describe, expect, it } from "vitest";
import { validationError } from "./validation-error.ts";

interface Stroke {
  type: "stroke";
  id: string;
  z: string;
  points: number[];
  style: { strokeStyle: string; lineWidth: number };
}

type Patch =
  | { op: "put"; shape: Stroke }
  | { op: "update"; id: string; props: { d: string } }
  | { op: "delete"; id: string };

interface Store {
  getScene(): { shapes: Record<string, unknown> };
  apply(patches: Patch | readonly Patch[]): void;
  appendPoints(id: string, points: readonly number[], pressures?: readonly number[]): boolean;
  beginStep(): { commit(): void; cancel(): void };
  onChange(listener: () => void): () => void;
}

const stroke = (id: string, points: number[] = [0, 0, 1, 1]): Stroke => ({
  type: "stroke",
  id,
  z: `${id}1`,
  points,
  style: { strokeStyle: "#000", lineWidth: 2 },
});

const put = (shape: Stroke): Patch => ({ op: "put", shape });
const ids = (store: Store): string[] => Object.keys(store.getScene().shapes).sort();

/**
 * The rules every `SceneStore` follows. Run with an empty store from each implementation
 * (`createSceneStore`, `bindScene`). `undo` undoes the last step of that store.
 */
export function storeContract(name: string, create: () => { store: Store; undo(): void }): void {
  describe(`${name}: SceneStore contract`, () => {
    it("apply writes patches, and onChange tells until it is unsubscribed", () => {
      const { store } = create();
      let n = 0;
      const off = store.onChange(() => n++);
      store.apply(put(stroke("a")));
      store.apply([put(stroke("b")), { op: "delete", id: "a" }]);
      expect(ids(store)).toEqual(["b"]);
      expect(n).toBeGreaterThanOrEqual(2);
      off();
      const seen = n;
      store.apply(put(stroke("c")));
      expect(n).toBe(seen);
    });

    it("apply with an invalid patch throws ValidationError and writes nothing", () => {
      const { store } = create();
      store.apply(put(stroke("a")));
      const bad: Patch[] = [put(stroke("b")), { op: "update", id: "a", props: { d: "M0 0" } }];
      expect(() => store.apply(bad)).toThrow(validationError());
      expect(ids(store)).toEqual(["a"]);
    });

    it("appendPoints adds points, and returns false for a stroke that does not exist", () => {
      const { store } = create();
      store.apply(put(stroke("a")));
      expect(store.appendPoints("a", [2, 2])).toBe(true);
      expect(store.getScene().shapes.a).toMatchObject({ points: [0, 0, 1, 1, 2, 2] });
      expect(store.appendPoints("none", [2, 2])).toBe(false);
      store.apply({ op: "delete", id: "a" });
      expect(store.appendPoints("a", [3, 3])).toBe(false);
    });

    it("appendPoints with invalid points or pressures throws ValidationError and writes nothing", () => {
      const { store } = create();
      store.apply(put(stroke("a")));
      expect(() => store.appendPoints("a", [3])).toThrow(validationError());
      expect(() => store.appendPoints("a", [Number.NaN, 1])).toThrow(validationError());
      expect(() => store.appendPoints("a", [3, 3], [0.5])).toThrow(validationError());
      expect(store.getScene().shapes.a).toMatchObject({ points: [0, 0, 1, 1] });
    });

    it("a committed step is one undo step", () => {
      const { store, undo } = create();
      store.apply(put(stroke("base")));
      const step = store.beginStep();
      store.apply(put(stroke("a")));
      store.apply(put(stroke("b")));
      step.commit();
      expect(ids(store)).toEqual(["a", "b", "base"]);
      undo();
      expect(ids(store)).toEqual(["base"]);
    });

    it("a cancelled step reverts and leaves no history", () => {
      const { store, undo } = create();
      store.apply(put(stroke("base")));
      const step = store.beginStep();
      store.apply(put(stroke("a")));
      step.cancel();
      expect(ids(store)).toEqual(["base"]);
      undo();
      expect(ids(store)).toEqual([]);
    });

    it("beginStep while a step is open throws Error", () => {
      const { store } = create();
      const step = store.beginStep();
      expect(() => store.beginStep()).toThrow(Error);
      step.commit();
      expect(() => store.beginStep().commit()).not.toThrow();
    });
  });
}
