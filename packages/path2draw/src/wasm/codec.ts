import type { Issue } from "../core/result.ts";

/** Values as bytes, in both directions. `crates/path2draw-wasm/src/codec.rs` is the other side. */
const UNDEFINED = 0;
const NULL = 1;
const FALSE = 2;
const TRUE = 3;
const NUMBER = 4;
const TEXT = 5;
const NUMBERS = 6;
const LIST = 7;
const OBJECT = 8;
const OTHER = 9;
/** The value that the object before had under this name */
const SAME = 10;
/** In place of the number of a name, before a text */
const OTHER_NAME = 255;

/** Up to these lengths a loop is quicker than a call of the browser, which a browser takes long to begin */
const LONGEST_READ_BY_HAND = 24;
const LONGEST_WRITTEN_BY_HAND = 512;
/** No value of a drawing has as many lists and objects in each other. The module reads them with its own stack, which is small */
const DEEPEST = 16;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const HALF_OF_A_PAIR = /\p{Surrogate}/u;

export class Writer {
  #bytes = new Uint8Array(1 << 12);
  #view = new DataView(this.#bytes.buffer);
  #length = 0;
  #depth = 0;
  readonly #places: ReadonlyMap<string, number>;

  constructor(names: readonly string[]) {
    this.#places = new Map(names.map((name, i) => [name, i]));
  }

  /** What `work` writes. It is good until the next time */
  bytesOf(work: (writer: this) => void): Uint8Array {
    this.#length = 0;
    this.#depth = 0;
    work(this);
    return this.#bytes.subarray(0, this.#length);
  }

  #room(bytes: number): number {
    const at = this.#length;
    this.#length += bytes;
    if (this.#length > this.#bytes.length) {
      const before = this.#bytes;
      this.#bytes = new Uint8Array(this.#length * 2);
      this.#bytes.set(before);
      this.#view = new DataView(this.#bytes.buffer);
    }
    return at;
  }

  byte(n: number): void {
    const at = this.#room(1);
    this.#bytes[at] = n;
  }

  count(n: number): void {
    const at = this.#room(4);
    this.#view.setUint32(at, n, true);
  }

  number(n: number): void {
    const at = this.#room(8);
    this.#view.setFloat64(at, n, true);
  }

  numbers(list: ArrayLike<number>): void {
    this.count(list.length);
    const at = this.#room(8 * list.length);
    for (let i = 0; i < list.length; i++) {
      this.#view.setFloat64(at + 8 * i, list[i] as number, true);
    }
  }

  text(text: string): void {
    const most = 3 * text.length;
    const start = this.#room(4 + most) + 4;
    let written = 0;
    if (text.length <= LONGEST_WRITTEN_BY_HAND) {
      const bytes = this.#bytes;
      for (; written < text.length; written++) {
        const code = text.charCodeAt(written);
        if (code > 0x7f) break;
        bytes[start + written] = code;
      }
    }
    if (written < text.length) {
      const place = this.#bytes.subarray(start, start + most);
      written = encoder.encodeInto(text, place).written;
      if (written > text.length && HALF_OF_A_PAIR.test(text)) written = encodeHalves(text, place);
    }
    this.#view.setUint32(start - 4, written, true);
    this.#length = start + written;
  }

  value(value: unknown): void {
    if (typeof value === "string") {
      this.byte(TEXT);
      this.text(value);
    } else if (typeof value === "number") {
      this.byte(NUMBER);
      this.number(value);
    } else if (typeof value === "boolean") this.byte(value ? TRUE : FALSE);
    else if (value === undefined) this.byte(UNDEFINED);
    else if (value === null) this.byte(NULL);
    else if (this.#depth === DEEPEST) this.byte(OTHER);
    else {
      this.#depth++;
      if (Array.isArray(value)) this.#list(value);
      else if (isPlain(value)) {
        this.byte(OBJECT);
        this.object(value);
      } else this.byte(OTHER);
      this.#depth--;
    }
  }

  #list(list: readonly unknown[]): void {
    let isNumbers = true;
    // Not with `every`, which skips the holes of a list
    for (let i = 0; i < list.length && isNumbers; i++) isNumbers = typeof list[i] === "number";
    if (isNumbers) {
      this.byte(NUMBERS);
      this.numbers(list as readonly number[]);
      return;
    }
    this.byte(LIST);
    this.values(list);
  }

  values(list: readonly unknown[]): void {
    this.count(list.length);
    for (let i = 0; i < list.length; i++) this.value(list[i]);
  }

  texts(list: readonly string[]): void {
    this.count(list.length);
    for (const text of list) this.text(text);
  }

  object(object: object): void {
    const names = Object.keys(object);
    this.count(names.length);
    for (const name of names) {
      const place = this.#places.get(name);
      if (place === undefined) {
        this.byte(OTHER_NAME);
        this.text(name);
      } else this.byte(place);
      this.value((object as Record<string, unknown>)[name]);
    }
  }
}

function isPlain(value: unknown): value is object {
  if (typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** As `encodeInto`, but a half of a surrogate pair that stands alone is kept */
function encodeHalves(text: string, place: Uint8Array): number {
  let at = 0;
  for (const character of text) {
    const code = character.codePointAt(0) as number;
    if (code >= 0xd800 && code <= 0xdfff) {
      place[at++] = 0xe0 | (code >> 12);
      place[at++] = 0x80 | ((code >> 6) & 0x3f);
      place[at++] = 0x80 | (code & 0x3f);
    } else at += encoder.encodeInto(character, place.subarray(at)).written;
  }
  return at;
}

function decodeHalves(bytes: Uint8Array): string {
  let text = "";
  let done = 0;
  for (let i = 0; i < bytes.length; i++) {
    const [first, second, third] = [bytes[i], bytes[i + 1], bytes[i + 2]] as number[];
    if (first !== 0xed || (second as number) < 0xa0) continue;
    text += decoder.decode(bytes.subarray(done, i));
    text += String.fromCharCode(
      0xd000 | (((second as number) & 0x3f) << 6) | ((third as number) & 0x3f),
    );
    done = i + 3;
  }
  return text + decoder.decode(bytes.subarray(done));
}

/** Reads what the module answers: a view of its memory, which is good until the next call */
export class Reader {
  readonly #bytes: Uint8Array;
  readonly #view: DataView;
  readonly #names: readonly string[];
  #at = 0;

  constructor(bytes: Uint8Array, names: readonly string[]) {
    this.#bytes = bytes;
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.#names = names;
  }

  byte(): number {
    return this.#view.getUint8(this.#at++);
  }

  count(): number {
    this.#at += 4;
    return this.#view.getUint32(this.#at - 4, true);
  }

  number(): number {
    this.#at += 8;
    return this.#view.getFloat64(this.#at - 8, true);
  }

  numbers(): number[] {
    const list: number[] = [];
    for (let i = this.count(); i > 0; i--) list.push(this.number());
    return list;
  }

  text(): string {
    const length = this.count();
    const start = this.#at;
    this.#at += length;
    if (length <= LONGEST_READ_BY_HAND) {
      let text = "";
      for (let i = start; i < this.#at; i++) {
        const code = this.#bytes[i] as number;
        if (code > 0x7f) break;
        text += String.fromCharCode(code);
      }
      if (text.length === length) return text;
    }
    const bytes = this.#bytes.subarray(start, this.#at);
    try {
      return decoder.decode(bytes);
    } catch {
      return decodeHalves(bytes);
    }
  }

  value(): unknown {
    switch (this.byte()) {
      case NULL:
        return null;
      case FALSE:
        return false;
      case TRUE:
        return true;
      case NUMBER:
        return this.number();
      case TEXT:
        return this.text();
      case NUMBERS:
        return this.numbers();
      case LIST:
        return Array.from({ length: this.count() }, () => this.value());
      case OBJECT:
        return this.object();
      default:
        return undefined;
    }
  }

  /** `before`: the object that its values can be left out for */
  object(before?: object): Record<string, unknown> {
    const object: Record<string, unknown> = {};
    for (let i = this.count(); i > 0; i--) {
      const place = this.byte();
      const name = place === OTHER_NAME ? this.text() : (this.#names[place] as string);
      if (this.#bytes[this.#at] === SAME) {
        this.#at++;
        object[name] = (before as Record<string, unknown>)[name];
      } else object[name] = this.value();
    }
    return object;
  }
}

export const readIssues = (from: Reader): Issue[] =>
  Array.from({ length: from.count() }, () => ({
    path: from.text(),
    code: from.text(),
    message: from.text(),
  }));
