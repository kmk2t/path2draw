import { LETTERS, SINGLES } from "../src/wasm/from-text.ts";

/** The bytes as `bytesOf` of `src/wasm/from-text.ts` reads them */
export function textOf(bytes) {
  const counts = new Array(256).fill(0);
  for (const byte of bytes) counts[byte]++;
  const order = [...counts.keys()].sort((a, b) => counts[b] - counts[a] || a - b);
  const letter = (place) => String.fromCharCode(LETTERS[place]);
  const written = [];
  order.forEach((byte, place) => {
    const rest = place - SINGLES;
    written[byte] =
      rest < 0
        ? letter(place)
        : letter(SINGLES + Math.floor(rest / LETTERS.length)) + letter(rest % LETTERS.length);
  });
  const table = Buffer.from(order).toString("hex");
  return table + Array.from(bytes, (byte) => written[byte]).join("");
}
