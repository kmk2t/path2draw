import type { ShapeId } from "./types.ts";

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** A shape ID that never collides (62 characters × 21 digits, cryptographic random numbers; about 125 bits). */
export function newShapeId(): ShapeId {
  const bytes = new Uint8Array(21);
  // The lib does not include the DOM, so declare only the types we need ourselves (they exist in browsers, Node, Workers, and Deno)
  const { crypto } = globalThis as unknown as {
    crypto: { getRandomValues(a: Uint8Array): Uint8Array };
  };
  crypto.getRandomValues(bytes);
  let id = "";
  for (const b of bytes) id += ALPHABET.charAt(b % 62);
  return id;
}
