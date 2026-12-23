import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parsePathData } from "./parse.ts";

const OLD_NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

const readWithRegex = (text: string): number | null => {
  OLD_NUMBER.lastIndex = 0;
  const found = OLD_NUMBER.exec(text);
  const value = found ? Number(found[0]) : Number.NaN;
  return Number.isFinite(value) ? value + 0 : null;
};

const readAsH = (text: string): number | null => {
  const command = parsePathData(`M0 0H${text}`).commands[1];
  return command ? (command[1] as number) : null;
};

const EDGES = [
  "0",
  "-0",
  "+0",
  "-0.0",
  "-.0",
  "1.",
  ".5",
  "-.5",
  "+12.34",
  "1.5.5",
  "-1-2",
  "1..2",
  "007",
  "1e5",
  "1E-5",
  "-1.5e+3",
  "1e",
  "1e+",
  "1ex",
  "1e999",
  ".",
  "-",
  "+",
  "+.",
  "--1",
  "e5",
  "",
  "123456789012345",
  "1234567890123456",
  "9007199254740993",
  "0.1234567890123456",
  "000000000000000001.5",
  "0.000000000000001",
  "0.30000000000000004",
  `1${"0".repeat(400)}`,
];

const digits = fc.string({ unit: fc.constantFrom(..."0123456789"), minLength: 1, maxLength: 20 });
const numberText = fc
  .tuple(
    fc.constantFrom("", "-", "+"),
    fc.oneof(
      digits,
      digits.map((a) => `${a}.`),
      digits.map((a) => `.${a}`),
      fc.tuple(digits, digits).map(([a, b]) => `${a}.${b}`),
    ),
    fc.oneof(
      { weight: 4, arbitrary: fc.constant("") },
      {
        weight: 1,
        arbitrary: fc
          .tuple(fc.constantFrom("e", "E", "e-", "e+"), fc.integer({ min: 0, max: 30 }))
          .map(([e, power]) => `${e}${power}`),
      },
    ),
  )
  .map((parts) => parts.join(""));

describe("reading a number", () => {
  it("gives what the regex and Number() give at the edges", () => {
    for (const text of EDGES) expect(readAsH(text), text).toBe(readWithRegex(text));
  });

  it("gives the same for any mix of the characters of a number", () => {
    const text = fc.string({ unit: fc.constantFrom(..."0123456789..--++eE"), maxLength: 24 });
    fc.assert(
      fc.property(text, (t) => Object.is(readAsH(t), readWithRegex(t))),
      { numRuns: 20000 },
    );
  });

  it("splits numbers written one after another at the same places", () => {
    const list = fc.array(fc.tuple(numberText, fc.constantFrom("", " ", ",")), {
      minLength: 2,
      maxLength: 12,
    });
    fc.assert(
      fc.property(list, (items) => {
        const text = items.map(([number, separator], i) => (i ? separator : "") + number).join("");
        const expected: number[] = [];
        let at = 0;
        while (at < text.length) {
          OLD_NUMBER.lastIndex = text[at] === " " || text[at] === "," ? at + 1 : at;
          const found = OLD_NUMBER.exec(text);
          if (!found || !Number.isFinite(Number(found[0]))) break;
          expected.push(Number(found[0]) + 0);
          at = OLD_NUMBER.lastIndex;
        }
        const { commands, error } = parsePathData(`M${text}`);
        const read = commands.flatMap((command) => command.slice(1) as number[]);
        expect(read).toStrictEqual(expected.slice(0, expected.length - (expected.length % 2)));
        expect(error === null).toBe(at === text.length && expected.length % 2 === 0);
      }),
      { numRuns: 3000 },
    );
  });
});
