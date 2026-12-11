import { describe, expect, it } from "vitest";
import { parseArgs } from "./args.ts";
import { EXIT_CODES, flagsOf, OPTIONS, USAGE } from "./options.ts";

const SAMPLE_VALUES: Record<string, string> = {
  "<text>": "Draw the login screen",
  "<file>": "shot.png",
  "<WxH>": "200x100",
  "<list>": "#111111,#c81e1e",
  "<f>": "svg",
  "<path>": "./out/login",
  "<n>": "8080",
  "<sec>": "30",
};

describe("the options that --help and the READMEs list", () => {
  it.each(
    OPTIONS.flatMap(({ names, value }) =>
      names.map((name) => (value === undefined ? [name] : [name, SAMPLE_VALUES[value] ?? "?"])),
    ),
  )("parseArgs takes %s %s", (...argv) => {
    expect(parseArgs(argv).ok, argv.join(" ")).toBe(true);
  });

  it("are each in --help once, in their order", () => {
    const listed = [...USAGE.matchAll(/^ {2}(-\S.*?)(?: {2,}|$)/gm)].map((m) => m[1]);
    expect(listed).toEqual(OPTIONS.map(flagsOf));
  });

  it("have a text for each README, of 200 characters at most and with no | that would split a cell of the table", () => {
    for (const option of [...OPTIONS, ...EXIT_CODES]) {
      for (const text of [option.readme.en, option.readme.ja]) {
        expect(text.trim(), JSON.stringify(option)).not.toBe("");
        expect(text.length, text).toBeLessThanOrEqual(200);
        expect(text, JSON.stringify(option)).not.toContain("|");
      }
    }
  });
});

it("--help has every exit code, and lines of 100 characters at most", () => {
  const codes = [...USAGE.matchAll(/^ {2}(\d+) +\S/gm)].map((m) => Number(m[1]));
  expect(codes).toEqual(EXIT_CODES.map((exit) => exit.code));
  for (const line of USAGE.split("\n")) expect(line.length, line).toBeLessThanOrEqual(100);
});
