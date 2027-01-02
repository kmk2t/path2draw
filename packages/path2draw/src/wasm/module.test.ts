import { expect, test } from "vitest";
import { sceneFromData } from "../../testing/scenes.ts";
import type { Exports } from "./module.ts";
import { newModule } from "./shared.ts";
import { createWasmStore } from "./store.ts";

const fade = { type: "fade", to: "in", duration: 1 };
const DATA = {
  schema: 2,
  width: 100,
  height: 80,
  shapes: Object.fromEntries(
    ["a", "b"].map((id, i) => [
      id,
      {
        type: "path",
        id,
        d: `M${10 + 30 * i} 10h20v20z`,
        z: `V${i + 1}`,
        style: { fillStyle: "#123456", shadowColor: "#000", shadowBlur: 2 },
        motion: fade,
        filter: [{ type: "glitch", amount: 2, duration: 1 }],
        groups: ["g"],
        groupMotions: { g: { type: "morph", duration: 1 } },
      },
    ]),
  ),
};
// In this order: a part that is used once stays
test("a page without the parts shows, changes and exports a drawing in which something moves", () => {
  const { inModule, ...store } = createWasmStore(newModule(), sceneFromData(DATA));
  inModule.painter.area();
  expect(inModule.pick(25, 12, 2, [])?.id).toBe("a");
  const erasing = inModule.erase(4, false, []);
  erasing.to(25, 12);
  erasing.end();
  expect(store.getScene().shapes.a).toBeUndefined();
  store.undo();
  inModule.regroup("ungroup", ["g"]);
  expect(store.getScene().shapes.a?.groups).toBeUndefined();
  store.undo();
  expect(store.getScene().shapes.a?.groups).toEqual(["g"]);
  expect(inModule.svg()).toContain("#123456");
});

test("a page without the parts cannot call them, and keeps its drawing", () => {
  const { inModule, ...store } = createWasmStore(newModule(), sceneFromData(DATA));
  expect(() => inModule.motions.times()).toThrow("motions");
  expect(() => inModule.frames(["a"], 1)).toThrow("frames");
  expect(Object.keys(store.getScene().shapes)).toEqual(["a", "b"]);
});

test("a part joins drawings that are there already", async () => {
  const { inModule } = createWasmStore(newModule(), sceneFromData(DATA));
  const { useMotion } = await import("./use-motion.ts");
  useMotion();
  expect(inModule.svg({}, false)).toContain("<animate");
  expect(inModule.motions.times().seconds).toBe(1);
  const { useEdit } = await import("./use-edit.ts");
  useEdit();
  expect(inModule.frames(["a"], 1).all).not.toBeNull();
});

test("a part joins again after the module has stopped halfway", async () => {
  const { useMotion } = await import("./use-motion.ts");
  useMotion();
  const module = newModule();
  const { inModule } = createWasmStore(module, sceneFromData(DATA));
  expect(inModule.motions.times().seconds).toBe(1);
  const wrong = module.exports.svg as (bytes: number) => ReturnType<Exports["svg"]>;
  expect(() => wrong(-1)).toThrow();
  expect(inModule.motions.times().seconds).toBe(1);
});
