import fc from "fast-check";
import { expect, it } from "vitest";
import { bytesOf } from "../src/wasm/from-text.ts";
import { textOf } from "./wasm-text.mjs";

it("reads the bytes that it writes, with every byte in them or none", () => {
  const all = Uint8Array.from({ length: 1000 }, (_, i) => i ** 2 / 7);
  const everyByte = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (const bytes of [all, everyByte, new Uint8Array()]) {
    expect(bytesOf(textOf(bytes))).toEqual(bytes);
  }
  fc.assert(
    fc.property(fc.uint8Array({ maxLength: 600 }), (bytes) => {
      const text = textOf(bytes);
      expect(text).toMatch(/^[ -~]*$/);
      expect(text).not.toMatch(/["$<\\`]/);
      expect(bytesOf(text)).toEqual(bytes);
    }),
  );
});
