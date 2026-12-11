import { expect, it } from "vitest";
import { parseArgs, REMOVED, savePathProblem } from "./args.ts";
import { MAX_NAME_LENGTH, USAGE } from "./options.ts";

const ok = (argv: string[]) => {
  const r = parseArgs(argv);
  if (!r.ok) throw new Error(r.message);
  return r.options;
};

const message = (argv: string[]) => {
  const r = parseArgs(argv);
  if (r.ok) throw new Error("expected an error");
  return r.message;
};

it("has defaults", () => {
  expect(ok([])).toEqual({
    timeoutSec: 600,
    save: undefined,
    format: "png",
    size: undefined,
    colors: undefined,
    open: false,
    description: undefined,
    image: undefined,
    port: 0,
    help: false,
    version: false,
  });
});

it("reads --description and --open", () => {
  expect(ok(["--description", "draw the layout", "--open"])).toMatchObject({
    description: "draw the layout",
    open: true,
  });
  expect(ok(["--description", "あ".repeat(200)]).description).toHaveLength(200);
});

it("still reads --message, the old name of --description", () => {
  expect(ok(["--message", "draw the layout"]).description).toBe("draw the layout");
  expect(ok(["--message", "old", "--description", "new"]).description).toBe("new");
});

it("does not list --message in the usage as an option of its own", () => {
  expect(USAGE).toContain("--description <text>");
  expect(USAGE).toContain("The older name --message still works");
  expect(USAGE).not.toMatch(/^\s+--message /m);
});

it.each([
  [["--description"], "--description needs some text"],
  [["--description", ""], "--description needs some text"],
  [["--description", "   "], "--description needs some text"],
  [["--description", "a".repeat(201)], "--description must be 200 characters or fewer"],
  [["--description", "あ".repeat(201)], "--description must be 200 characters or fewer"],
  [["--message"], "--message needs some text"],
  [["--message", ""], "--message needs some text"],
  [["--message", "a".repeat(201)], "--message must be 200 characters or fewer"],
  [["--message", "あ".repeat(201)], "--message must be 200 characters or fewer"],
])("rejects %j with %s", (argv, text) => {
  expect(message(argv)).toBe(text);
});

it("reads --timeout, -h, -v", () => {
  expect(ok(["--timeout", "5"])).toMatchObject({ timeoutSec: 5 });
  expect(ok(["-h"]).help).toBe(true);
  expect(ok(["--help"]).help).toBe(true);
  expect(ok(["-v"]).version).toBe(true);
  expect(ok(["--version"]).version).toBe(true);
});

it.each([
  [["--timeout"]],
  [["--timeout", "abc"]],
  [["--timeout", "0"]],
  [["--timeout", "86401"]],
  [["--timeout", "-3"]],
  [["--port"]],
  [["--port", "0"]],
  [["--port", "70000"]],
  [["--port", "x"]],
  [["nope"]],
])("rejects %j", (argv) => {
  expect(parseArgs(argv).ok).toBe(false);
});

it("reads --port", () => {
  expect(ok(["--port", "8080"]).port).toBe(8080);
});

it("reads --image with --description and --open", () => {
  expect(ok(["--open", "--image", "shot.png", "--description", "fix this"])).toMatchObject({
    image: "shot.png",
    open: true,
    description: "fix this",
  });
});

it.each([
  [["--image"], "--image needs a file"],
  [["--image", ""], "--image needs a file"],
  [
    ["--image", "a.png", "--size", "800x600"],
    "--size and --image cannot be used together: the drawing gets the picture's size",
  ],
  [
    ["--size", "800x600", "--image", "a.png"],
    "--size and --image cannot be used together: the drawing gets the picture's size",
  ],
])("rejects %j with %s", (argv, text) => {
  expect(message(argv)).toBe(text);
});

it("reads --save as the folder and the file name in one", () => {
  expect(ok(["--save", "./out/login"]).save).toBe("./out/login");
  expect(ok(["--save", "login"]).save).toBe("login");
  expect(ok(["--save", "/tmp/a b/ログイン"]).save).toBe("/tmp/a b/ログイン");
});

it.each([
  [""],
  ["   "],
  ["out/"],
  ["out\\"],
  ["."],
  [".."],
  ["out/.."],
  ["out/."],
  [".hidden"],
  ["out/.hidden"],
  ["a\u0000b"],
  ["out/a\nb"],
  ["out/\u007f"],
  ["out/login.png"],
  ["out/login.SVG"],
  ["out/login "],
  ["out/ login"],
  ["out/login."],
  ["x".repeat(MAX_NAME_LENGTH + 1)],
  ["あ".repeat(MAX_NAME_LENGTH + 1)],
])("rejects --save %j", (path) => {
  expect(savePathProblem(path)).toBeTypeOf("string");
  expect(parseArgs(["--save", path]).ok).toBe(false);
});

it("allows a folder with dots and spaces in it, and a name of the longest length", () => {
  expect(savePathProblem("../shots/v1.2 beta/login")).toBeUndefined();
  expect(savePathProblem("~/shots/login-1")).toBeUndefined();
  expect(savePathProblem("x".repeat(MAX_NAME_LENGTH))).toBeUndefined();
  expect(savePathProblem("あ".repeat(MAX_NAME_LENGTH))).toBeUndefined();
});

it("rejects --save without a value", () => {
  expect(message(["--save"])).toBe("--save needs a path");
});

it("reads --format", () => {
  expect(ok(["--format", "png"]).format).toBe("png");
  expect(ok(["--format", "svg"]).format).toBe("svg");
  expect(ok(["--format", "both"]).format).toBe("both");
});

it.each([[["--format"]], [["--format", "jpg"]], [["--format", "PNG"]], [["--format", ""]]])(
  "rejects %j",
  (argv) => {
    expect(message(argv)).toBe("--format must be png, svg or both");
  },
);

it("reads --size", () => {
  expect(ok(["--size", "800x600"]).size).toEqual({ width: 800, height: 600 });
  expect(ok(["--size", "100x4000"]).size).toEqual({ width: 100, height: 4000 });
});

it.each([
  [["--size"]],
  [["--size", "800"]],
  [["--size", "800*600"]],
  [["--size", "800X600"]],
  [["--size", "800x"]],
  [["--size", "99x600"]],
  [["--size", "800x4001"]],
  [["--size", "0x0"]],
  [["--size", "-800x600"]],
  [["--size", "800.5x600"]],
])("rejects %j", (argv) => {
  expect(message(argv)).toMatch(/^--size must be <width>x<height>/);
});

it("reads --colors, in lower case and without the spaces", () => {
  expect(ok(["--colors", "#111111,#C81E1E, #1d4ed8"]).colors).toEqual([
    "#111111",
    "#c81e1e",
    "#1d4ed8",
  ]);
  expect(ok(["--colors", "#f00"]).colors).toEqual(["#f00"]);
  expect(ok(["--colors", "#000,#111,#222,#333,#444,#555,#666,#777"]).colors).toHaveLength(8);
});

it.each([
  [["--colors"]],
  [["--colors", ""]],
  [["--colors", "red"]],
  [["--colors", "#12345"]],
  [["--colors", "#111111,"]],
  [["--colors", "#111111;#222222"]],
  [["--colors", "rgb(0,0,0)"]],
  [["--colors", "#111,#111"]],
  [["--colors", "#ABC,#abc"]],
  [["--colors", "#000,#111,#222,#333,#444,#555,#666,#777,#888"]],
])("rejects %j", (argv) => {
  expect(message(argv)).toMatch(/^--colors must be 1 to 8 different colors as #rgb or #rrggbb/);
});

it.each(Object.keys(REMOVED))("tells how to move on from the removed %s", (option) => {
  const result = parseArgs([option, "x"]);
  expect(result).toEqual({ ok: false, message: REMOVED[option] });
  expect(message([option])).toContain(`${option} was removed`);
});

it("explains that --out and --name became --save, and --lan and --host are gone", () => {
  expect(message(["--out", "./out"])).toContain("--save <folder>/drawing");
  expect(message(["--name", "login"])).toContain("--save <folder>/<name>");
  expect(message(["--lan"])).toContain("always listens on the local network");
  expect(message(["--host", "10.0.0.2"])).toContain("first local network address");
});

it("lists no removed option in the usage", () => {
  for (const option of Object.keys(REMOVED)) expect(USAGE).not.toContain(`  ${option} `);
});
