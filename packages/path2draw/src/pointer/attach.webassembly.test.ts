import { afterEach, expect, it, vi } from "vitest";
import { fakeCanvas } from "../../testing/canvas.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const refusal = new Error("Refused by the Content Security Policy");

it.each([
  ["turned off", undefined],
  [
    "refused",
    {
      compile: () => Promise.reject(refusal),
      Module: class {
        constructor() {
          throw refusal;
        }
      },
    },
  ],
])("tells what to do when WebAssembly is %s, before the canvas is touched", async (_, wasm) => {
  vi.resetModules();
  vi.stubGlobal("WebAssembly", wasm);
  const { draw } = await import("./attach.ts");
  const canvas = fakeCanvas();
  const getContext = vi.spyOn(canvas, "getContext");
  expect(() => draw(canvas)).toThrow("'wasm-unsafe-eval'");
  expect(getContext).not.toHaveBeenCalled();
});
