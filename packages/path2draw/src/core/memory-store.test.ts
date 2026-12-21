import { describe, expect, it } from "vitest";
import { storeContract } from "../../testing/store-contract.ts";
import { validationError } from "../../testing/validation-error.ts";
import { createSceneStore } from "./memory-store.ts";

type Patch = Parameters<ReturnType<typeof createSceneStore>["applyAsOwnStep"]>[0][number];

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
    expect(scene).toEqual({ schema: 2, width: 40, height: 30, background: "#fff", shapes: {} });
  });

  it("starts from a scene, and throws ValidationError for an invalid one", () => {
    const scene = createSceneStore({ width: 10, height: 10 }).getScene();
    expect(createSceneStore(scene).getScene()).toEqual(scene);
    expect(() => createSceneStore({ width: -1, height: 10 })).toThrow(validationError());
    expect(() => createSceneStore({ ...scene, schema: 3 } as never)).toThrow(validationError());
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

describe("createSceneStore().applyAsOwnStep", () => {
  it("writes the patches as one undo step, and tells the listeners once", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    let n = 0;
    store.onChange(() => n++);
    store.applyAsOwnStep([stroke("a"), stroke("b")]);
    expect(ids(store)).toEqual(["a", "b"]);
    expect(n).toBe(1);
    store.undo();
    expect(ids(store)).toEqual([]);
    store.redo();
    expect(ids(store)).toEqual(["a", "b"]);
  });

  it("writes nothing if one patch is invalid", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    const bad = { op: "bogus", id: "a" } as unknown as Patch;
    expect(() => store.applyAsOwnStep([stroke("a"), bad])).toThrow(validationError());
    expect(ids(store)).toEqual([]);
    expect(store.canUndo).toBe(false);
  });

  it("while a step is open, is a step of its own before it, and a cancel of the open step keeps it", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    const step = store.beginStep();
    store.apply(stroke("a"));
    store.applyAsOwnStep([stroke("b")]);
    expect(ids(store)).toEqual(["a", "b"]);
    step.cancel();
    expect(ids(store)).toEqual(["b"]);
    store.undo();
    expect(ids(store)).toEqual([]);
  });

  it("while a step is open, undo takes back the open step first and then the own step", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    const step = store.beginStep();
    store.apply(stroke("a"));
    store.applyAsOwnStep([stroke("b")]);
    step.commit();
    store.undo();
    expect(ids(store)).toEqual(["b"]);
    store.undo();
    expect(ids(store)).toEqual([]);
  });
});

describe("createSceneStore: writeOutsideHistory, the shapes another copy of the drawing wrote", () => {
  type Shape = Extract<Patch, { op: "put" }>["shape"];
  const shapeOf = (id: string): Shape => (stroke(id) as { shape: Shape }).shape;

  it("does not change canUndo or canRedo, and tells listeners once", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    draw(store, "a");
    draw(store, "b");
    store.undo();
    let n = 0;
    store.onChange(() => n++);
    store.writeOutsideHistory({ x: shapeOf("x") });
    expect([store.canUndo, store.canRedo, n]).toEqual([true, true, 1]);
    expect(ids(store)).toEqual(["a", "x"]);
  });

  it("a shape written after your own step stays after your undo() and redo()", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    draw(store, "a");
    store.writeOutsideHistory({ x: shapeOf("x") });
    store.undo();
    expect(ids(store)).toEqual(["x"]);
    store.redo();
    expect(ids(store)).toEqual(["a", "x"]);
  });

  it("a shape removed with null does not come back with undo() or redo()", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    draw(store, "a");
    draw(store, "b");
    store.undo();
    store.writeOutsideHistory({ a: null, b: null });
    expect(ids(store)).toEqual([]);
    store.redo();
    expect(ids(store)).toEqual([]);
    store.undo();
    store.undo();
    expect(ids(store)).toEqual([]);
  });

  it("a shape written while a step is open stays when the step is cancelled, and when it is committed and undone", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    const cancelled = store.beginStep();
    store.apply(stroke("a"));
    store.writeOutsideHistory({ x: shapeOf("x") });
    cancelled.cancel();
    expect(ids(store)).toEqual(["x"]);
    expect(store.canUndo).toBe(false);

    const committed = store.beginStep();
    store.apply(stroke("b"));
    store.writeOutsideHistory({ y: shapeOf("y") });
    committed.commit();
    expect(ids(store)).toEqual(["b", "x", "y"]);
    store.undo();
    expect(ids(store)).toEqual(["x", "y"]);
    expect(store.canUndo).toBe(false);
  });

  it("a step that changed nothing but saw a write commits no undo step", () => {
    const store = createSceneStore({ width: 10, height: 10 });
    draw(store, "a");
    store.undo();
    const step = store.beginStep();
    store.writeOutsideHistory({ x: shapeOf("x") });
    step.commit();
    expect([store.canUndo, store.canRedo]).toEqual([false, true]);
    expect(ids(store)).toEqual(["x"]);
  });

  it("works with historyLimit 0, and does nothing for a shape that is not there", () => {
    const store = createSceneStore({ width: 10, height: 10 }, { historyLimit: 0 });
    let n = 0;
    store.onChange(() => n++);
    store.writeOutsideHistory({ none: null });
    expect(n).toBe(0);
    store.writeOutsideHistory({ x: shapeOf("x") });
    expect([ids(store), store.canUndo, n]).toEqual([["x"], false, 1]);
  });
});
