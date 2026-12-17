import { describe, expect, it } from "vitest";
import { type FakeStore, fakeStore, type Patch, type Shape } from "../../testing/fake-store.ts";
import { asPressed, writeExisting } from "./frame.ts";

const shape = (id: string, z: string): Shape => ({
  type: "path",
  id,
  z,
  d: "M0 0L10 10",
  style: { strokeStyle: "#000" },
});

const move = (id: string): Patch => ({
  op: "update",
  id,
  props: { transform: [1, 0, 0, 1, 5, 5] },
});

/** The part of a tool env that `asPressed` and `writeExisting` read, over the fake store. */
const envOf = (
  store: FakeStore,
  touchable?: (shape: Shape) => boolean,
): Parameters<typeof asPressed>[0] =>
  ({ store, ...(touchable && { touchable }) }) as unknown as Parameters<typeof asPressed>[0];

function setup() {
  const store = fakeStore([shape("a", "a"), shape("b", "b")]);
  const pressed = Object.values(store.getScene().shapes);
  return { store, pressed, env: envOf(store) };
}

describe("asPressed", () => {
  it("is true for a shape as it was pressed", () => {
    const { env, pressed } = setup();
    expect(asPressed(env, pressed[0] as Shape)).toBe(true);
  });

  it("is false after the shape was changed, removed, hidden or locked", () => {
    for (const patch of [
      { op: "update", id: "a", props: { style: { strokeStyle: "#f00" } } },
      { op: "delete", id: "a" },
      { op: "update", id: "a", props: { hidden: true } },
      { op: "update", id: "a", props: { locked: true } },
    ] as const) {
      const { env, store, pressed } = setup();
      store.apply(patch);
      expect(asPressed(env, pressed[0] as Shape)).toBe(false);
    }
  });

  it("is false for a shape env.touchable refuses", () => {
    const { store, pressed } = setup();
    expect(
      asPressed(
        envOf(store, () => false),
        pressed[0] as Shape,
      ),
    ).toBe(false);
  });
});

describe("writeExisting", () => {
  it("writes the patches of the shapes as pressed, as one step", () => {
    const { env, store, pressed } = setup();
    writeExisting(env, pressed, [move("a"), move("b")]);
    expect(store.steps).toHaveLength(1);
    expect(store.steps[0]).toEqual([move("a"), move("b")]);
  });

  it("skips a shape changed since the press", () => {
    const { env, store, pressed } = setup();
    store.apply({ op: "update", id: "a", props: { style: { strokeStyle: "#f00" } } });
    writeExisting(env, pressed, [move("a"), move("b")]);
    expect(store.steps).toHaveLength(2);
    expect(store.steps[1]).toEqual([move("b")]);
  });

  it("skips a removed shape, a hidden one and a locked one", () => {
    const { env, store, pressed } = setup();
    store.apply({ op: "delete", id: "a" });
    store.apply({ op: "update", id: "b", props: { hidden: true } });
    const steps = store.steps.length;
    writeExisting(env, pressed, [move("a"), move("b")]);
    expect(store.steps).toHaveLength(steps);

    const locked = setup();
    locked.store.apply({ op: "update", id: "a", props: { locked: true } });
    const lockedSteps = locked.store.steps.length;
    writeExisting(locked.env, locked.pressed, [move("a")]);
    expect(locked.store.steps).toHaveLength(lockedSteps);
  });

  it("skips a shape env.touchable refuses", () => {
    const { store, pressed } = setup();
    writeExisting(
      envOf(store, (s) => s.id !== "a"),
      pressed,
      [move("a"), move("b")],
    );
    expect(store.steps).toEqual([[move("b")]]);
  });

  it("writes no step when every patch is skipped", () => {
    const { store, pressed } = setup();
    writeExisting(
      envOf(store, () => false),
      pressed,
      [move("a"), move("b")],
    );
    expect(store.steps).toEqual([]);
  });

  it("ignores patches of ids that were not pressed", () => {
    const { env, store, pressed } = setup();
    writeExisting(env, [pressed[0] as Shape], [move("a"), move("b")]);
    expect(store.steps).toEqual([[move("a")]]);
  });
});
