const SPACE = 32;
const TILDE = 126;
/** Characters that a string in a script cannot have as they are, and `<`, which may end a script in HTML */
const LEFT_OUT = '"$<\\`';
const BYTES = 256;
/** Each of the last characters stands for a byte only together with the one after it */
const PAIRS = 2;

/** The characters that bytes are written with */
export const LETTERS: readonly number[] = Array.from(
  { length: TILDE - SPACE + 1 },
  (_, i) => SPACE + i,
).filter((code) => !LEFT_OUT.includes(String.fromCharCode(code)));
export const SINGLES: number = LETTERS.length - PAIRS;

/**
 * The bytes of a module in a script (`scripts/wasm-text.mjs` writes them): first all bytes from the
 * most frequent one, as hexadecimal digits, and then one character for each of the frequent ones and
 * two for each of the others. A server compresses this to as little as the module itself, and
 * base64 to a quarter more.
 */
export function bytesOf(text: string): Uint8Array<ArrayBuffer> {
  const places = new Uint8Array(TILDE + 1);
  LETTERS.forEach((code, place) => {
    places[code] = place;
  });
  const order = Uint8Array.from({ length: BYTES }, (_, i) =>
    Number.parseInt(text.slice(2 * i, 2 * i + 2), 16),
  );
  const bytes = new Uint8Array(text.length - 2 * BYTES);
  let length = 0;
  for (let at = 2 * BYTES; at < text.length; at++) {
    let place = places[text.charCodeAt(at)] as number;
    if (place >= SINGLES) {
      place =
        SINGLES + (place - SINGLES) * LETTERS.length + (places[text.charCodeAt(++at)] as number);
    }
    bytes[length++] = order[place] as number;
  }
  return bytes.slice(0, length);
}
