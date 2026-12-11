import { describe, expect, it } from "vitest";
import { storeContract } from "../../testing/store-contract.ts";
import { validationError } from "../../testing/validation-error.ts";
import { createSceneStore } from "./memory-store.ts";

type Patch = Parameters<ReturnType<typeof createSceneStore>["apply"]>[0];

storeContract("createSceneStore", () => {
  const store = createSceneStore({ width: 100, height: 100 });
  return { store, undo: () => store.undo() };
});

const stroke = (id: string): Patch => ({
  op: "put",
  shape: {
    type: "stroke",
    id,
    z: `${id}1`,
    points: [0, 0, 1, 1],
    style: { strokeStyle: "#000", lineWidth: 2 },
  },
});

const ids = (store: ReturnType<typeof createSceneStore>) =>
  Object.keys(store.getScene().shapes).sort();

function draw(store: ReturnType<typeof createSceneStore>, id: string): void {
  const step = store.beginStep();
  store.apply(stroke(id));
  step.commit();
}

describe("createSceneStore", () => {
  it("starts empty from a size, with the background", () => {
    const scene = createSceneStore({ width: 40, height: 30, background: "#fff" }).getScene();
    expect(scene).toEqual({ schema: 1, width: 40, height: 30, background: "#fff", shapes: {} });
  });

  it("starts from a scene, and throws ValidationError for an invalid one", () => {
    const scene = createSceneStore({ width: 10, height: 10 }).getScene();
    expect(createSceneStore(scene).getScene()).toEqual(scene);
    expect(() => createSceneStore({ width: -1, height: 10 })).toThrow(validationError());
    expect(() => createSceneStore({ ...scene, schema: 2 } as never)).toThrow(validationError());
  });

  it("undoes and redoes one step at a time", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    expect(store.canUndo).toBe(false);
    draw(store, "a");
    draw(store, "b");
    expect(store.canUndo).toBe(true);
    expect(store.canRedo).toBe(false);
    store.undo();
    expect(ids(store)).toEqual(["a"]);
    store.undo();
    store.undo();
    expect(ids(store)).toEqual([]);
    expect(store.canUndo).toBe(false);
    store.redo();
    store.redo();
    expect(ids(store)).toEqual(["a", "b"]);
    expect(store.canRedo).toBe(false);
  });

  it("drops the redo history when something new is drawn", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    draw(store, "a");
    store.undo();
    draw(store, "b");
    expect(store.canRedo).toBe(false);
  });

  it("keeps only historyLimit steps, and rejects invalid historyLimit", () => {
    const store = createSceneStore({ width: 10, height: 10 }, { historyLimit: 2 });
    draw(store, "a");
    draw(store, "b");
    draw(store, "c");
    store.undo();
    store.undo();
    store.undo();
    expect(ids(store)).toEqual(["a"]);

    const noUndo = createSceneStore({ width: 10, height: 10 }, { historyLimit: 0 });
    draw(noUndo, "a");
    expect(noUndo.canUndo).toBe(false);

    expect(() => createSceneStore({ width: 10, height: 10 }, { historyLimit: -1 })).toThrow(
      RangeError,
    );
    expect(() => createSceneStore({ width: 10, height: 10 }, { historyLimit: Number.NaN })).toThrow(
      RangeError,
    );
    expect(() =>
      createSceneStore({ width: 10, height: 10 }, { historyLimit: Number.POSITIVE_INFINITY }),
    ).toThrow(RangeError);
    expect(() => createSceneStore({ width: 10, height: 10 }, { historyLimit: 1.5 })).toThrow(
      RangeError,
    );
    expect(() =>
      createSceneStore({ width: 10, height: 10 }, { historyLimit: "2" as never }),
    ).toThrow(TypeError);
  });

  it("a step that changed nothing leaves no history", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    store.beginStep().commit();
    expect(store.canUndo).toBe(false);
  });

  it("does not undo or redo while a step is open", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    draw(store, "a");
    const step = store.beginStep();
    store.apply(stroke("b"));
    expect(store.canUndo).toBe(false);
    store.undo();
    expect(ids(store)).toEqual(["a", "b"]);
    step.commit();
    expect(store.canUndo).toBe(true);
  });

  it("a write outside a step is its own undo step", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    store.apply(stroke("a"));
    store.undo();
    expect(ids(store)).toEqual([]);
  });

  it("tells listeners on commit, undo and redo", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    draw(store, "a");
    let n = 0;
    store.onChange(() => n++);
    store.undo();
    store.redo();
    expect(n).toBe(2);
  });
});
