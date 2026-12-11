import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  decodePng,
  exifOrientation,
  jpegHeader,
  makePng,
  pattern,
  pixelOf,
  pngHeader,
} from "../testing/images.ts";
import { type CliIO, main, stamp } from "./cli.ts";
import { USAGE } from "./options.ts";

const root = new URL("..", import.meta.url).pathname;
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="960" viewBox="0 0 1280 960"><rect width="1280" height="960" fill="#fff"/><path d="M100 100L600 500" fill="none" stroke="#000" stroke-width="8"/></svg>';
const PNG = pngHeader(1280, 960);

function makeIO(extra: Partial<CliIO> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  let resolveUrl: (url: string) => void = () => {};
  const url = new Promise<string>((r) => {
    resolveUrl = r;
  });
  const io: CliIO = {
    stdout: (t) => void out.push(t),
    stderr(t) {
      err.push(t);
      const m = /^url=(.+)$/m.exec(t);
      if (m) resolveUrl(m[1] as string);
    },
    version: "9.9.9",
    loadHtml: async () => "<html>screen</html>",
    lanAddresses: () => [],
    ...extra,
  };
  return { io, out, err, url };
}

const post = (url: string, svg = SVG, png: Buffer | undefined = PNG) => {
  const u = new URL(url);
  return fetch(`${u.origin}/done${u.search}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(png === undefined ? { svg } : { svg, png: png.toString("base64") }),
  });
};

it("receives an SVG, writes the png only by default, prints key=value lines only", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
  const { io, out, url } = makeIO();
  const done = main(["--save", join(dir, "drawing")], io);
  const res = await post(await url);
  expect(res.status).toBe(200);
  expect(await done).toBe(0);

  const lines = out.join("").trimEnd().split("\n");
  expect(lines).toEqual([`png=${join(dir, "drawing.png")}`, "strokes=1"]);
  for (const line of lines) expect(line).toMatch(/^[a-z]+=\S+$/);
  const png = readFileSync(join(dir, "drawing.png"));
  expect([...png.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(existsSync(join(dir, "drawing.svg"))).toBe(false);
});

describe("--format and --save", () => {
  const run = async (argv: string[]) => {
    const { io, out, url } = makeIO();
    const done = main(argv, io);
    expect((await post(await url)).status).toBe(200);
    expect(await done).toBe(0);
    return out.join("");
  };

  it("--format both writes png and svg and prints png=, svg= and strokes=", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
    const base = join(dir, "drawing");
    expect(await run(["--format", "both", "--save", base])).toBe(
      `png=${base}.png\nsvg=${base}.svg\nstrokes=1\n`,
    );
    expect([...readFileSync(`${base}.png`).subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    expect(readFileSync(`${base}.svg`, "utf8")).toBe(SVG);
  });

  it("--format svg writes the svg only and prints svg= and strokes=", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
    const base = join(dir, "drawing");
    expect(await run(["--format", "svg", "--save", base])).toBe(`svg=${base}.svg\nstrokes=1\n`);
    expect(readFileSync(`${base}.svg`, "utf8")).toBe(SVG);
    expect(existsSync(`${base}.png`)).toBe(false);
  });

  it("--save is the folder and the file name: it makes the folders and names the files", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
    const base = join(dir, "a", "b c", "login");
    expect(await run(["--format", "both", "--save", base])).toBe(
      `png=${base}.png\nsvg=${base}.svg\nstrokes=1\n`,
    );
    expect(existsSync(join(dir, "a", "b c", "login.png"))).toBe(true);
    expect(existsSync(join(dir, "a", "b c", "login.svg"))).toBe(true);
  });

  it("a relative --save is from the current folder and the printed path is absolute", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
    const before = process.cwd();
    process.chdir(dir);
    try {
      const out = await run(["--save", "shots/login"]);
      const png = out.split("\n")[0];
      expect(png).toMatch(/^png=\//);
      expect(png?.endsWith("/shots/login.png")).toBe(true);
      expect(existsSync(join(dir, "shots", "login.png"))).toBe(true);
    } finally {
      process.chdir(before);
    }
  });

  it.each([
    [["--save", "out/"], "--save ends with a folder separator"],
    [["--save", "out/login.png"], "--save must not have the extension"],
    [["--save", "out/.."], '--save ends with ".."'],
    [["--save", ""], "--save needs a path"],
    [["--format", "jpg"], "--format must be png, svg or both"],
    [["--out", "out"], "--out was removed"],
    [["--name", "login"], "--name was removed"],
    [["--lan"], "--lan was removed"],
    [["--host", "10.0.0.2"], "--host was removed"],
  ])("%j exits 2 with a message that starts with %s", async (argv, start) => {
    const { io, out, err } = makeIO();
    expect(await main(argv, io)).toBe(2);
    expect(out).toEqual([]);
    expect(err.join("").startsWith(start)).toBe(true);
    expect(err.join("")).toContain(USAGE);
  });
});

describe("--description and --size", () => {
  const config = async (full: string) => {
    const u = new URL(full);
    return (await fetch(`${u.origin}/config${u.search}`)).json();
  };

  it("--description and the old --message both go to the screen as the request", async () => {
    for (const flag of ["--description", "--message"]) {
      const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
      const { io, url } = makeIO();
      const done = main([flag, "Draw the login", "--save", join(dir, "d")], io);
      const full = await url;
      expect(await config(full)).toMatchObject({
        width: 1280,
        height: 960,
        message: "Draw the login",
      });
      await post(full);
      expect(await done).toBe(0);
    }
  });

  it("--size sets the size of the screen and only a drawing of that size is accepted", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
    const { io, url } = makeIO();
    const done = main(["--size", "640x480", "--save", join(dir, "d")], io);
    const full = await url;
    expect(await config(full)).toEqual({ width: 640, height: 480 });
    expect((await post(full)).status).toBe(400);
    const small =
      '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"><path d="M10 10L600 400" fill="none" stroke="#000" stroke-width="4"/></svg>';
    expect((await post(full, small)).status).toBe(400);
    expect((await post(full, small, pngHeader(640, 480))).status).toBe(200);
    expect(await done).toBe(0);
    expect(existsSync(join(dir, "d.png"))).toBe(true);
  });

  it("--size larger than the default works too", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
    const { io, url } = makeIO();
    const done = main(["--size", "2000x1000", "--save", join(dir, "d")], io);
    const full = await url;
    expect(await config(full)).toEqual({ width: 2000, height: 1000 });
    const big =
      '<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1000" viewBox="0 0 2000 1000"><path d="M10 10L1900 900" fill="none" stroke="#000" stroke-width="4"/></svg>';
    expect((await post(full, big, pngHeader(2000, 1000))).status).toBe(200);
    expect(await done).toBe(0);
  });
});

it("guards the real server", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
  const { io, url } = makeIO();
  const done = main(["--save", join(dir, "drawing")], io);
  const full = await url;
  const u = new URL(full);

  expect((await fetch(`${u.origin}/`)).status).toBe(404);
  expect((await fetch(`${u.origin}/?t=bad`)).status).toBe(404);
  expect((await fetch(full)).status).toBe(200);
  expect((await post(`${u.origin}/?t=bad`)).status).toBe(403);
  const forged = await fetch(`${u.origin}/done${u.search}`, {
    method: "POST",
    headers: { origin: "http://evil.example" },
    body: JSON.stringify({ svg: SVG }),
  });
  expect(forged.status).toBe(403);
  const big = await fetch(`${u.origin}/done${u.search}`, {
    method: "POST",
    body: JSON.stringify({ svg: "x".repeat(6 * 1024 * 1024) }),
  });
  expect(big.status).toBe(413);
  expect(existsSync(join(dir, "drawing.png"))).toBe(false);

  expect((await post(full)).status).toBe(200);
  expect(await done).toBe(0);
});

it("a second POST gets 409", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
  const { io, url } = makeIO();
  const done = main(["--save", join(dir, "drawing")], io);
  const full = await url;
  const [a, b] = await Promise.all([post(full), post(full)]);
  expect([a.status, b.status].sort()).toEqual([200, 409]);
  expect(await done).toBe(0);
});

it("exits 124 on timeout", async () => {
  const { io, err } = makeIO();
  expect(await main(["--timeout", "1"], io)).toBe(124);
  expect(err.join("")).toContain("nothing was sent");
});

it("exits 130 when interrupted", async () => {
  let fire: () => void = () => {};
  const { io, url } = makeIO({
    onInterrupt(listener) {
      fire = listener;
      return () => {};
    },
  });
  const done = main([], io);
  await url;
  fire();
  expect(await done).toBe(130);
});

it("--open passes the URL and nothing else to the opener", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
  const calls: unknown[][] = [];
  const { io, url } = makeIO({
    openUrl: async (...args: unknown[]) => {
      calls.push(args);
    },
  });
  const done = main(
    ["--open", "--description", "<script>x</script>", "--save", join(dir, "drawing")],
    io,
  );
  const full = await url;
  expect(calls).toEqual([[full]]);
  expect(full).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/\?t=[A-Za-z0-9_-]+$/);
  await post(full);
  expect(await done).toBe(0);
});

it("--open does not fail when the browser cannot be opened", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
  const { io, url, err } = makeIO({
    openUrl: () => Promise.reject(new Error("no browser")),
  });
  const done = main(["--open", "--save", join(dir, "drawing")], io);
  const full = await url;
  await post(full);
  expect(await done).toBe(0);
  const lines = err
    .join("")
    .split("\n")
    .filter((l) => l.startsWith("Could not open"));
  expect(lines).toHaveLength(1);
});

it("without --open nothing is opened", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
  let opened = 0;
  const { io, url } = makeIO({
    openUrl: async () => {
      opened++;
    },
  });
  const done = main(["--save", join(dir, "drawing")], io);
  await post(await url);
  expect(await done).toBe(0);
  expect(opened).toBe(0);
});

it("the exit code table in --help matches every code the CLI returns", async () => {
  const help = makeIO();
  await main(["--help"], help.io);
  const section = help.out.join("").split("Exit codes:\n")[1] ?? "";
  const documented = section
    .split("\n")
    .map((l) => /^ {2}(\d+) {2,}/.exec(l)?.[1])
    .filter((c): c is string => c !== undefined)
    .map(Number);
  expect(documented).toEqual([0, 1, 2, 3, 124, 130]);

  const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
  const run = async (argv: string[], act?: (url: string) => Promise<void>) => {
    const { io, url } = makeIO();
    const done = main(argv, io);
    if (act) await act(await url);
    return { code: await done };
  };
  const cancel = async (full: string) => {
    const u = new URL(full);
    await fetch(`${u.origin}/cancel${u.search}`, { method: "POST" });
  };
  const interrupt = async () => {
    let fire: () => void = () => {};
    const { io, url } = makeIO({
      onInterrupt(listener) {
        fire = listener;
        return () => {};
      },
    });
    const done = main([], io);
    await url;
    fire();
    return done;
  };

  const actual = {
    0: (await run(["--save", join(dir, "drawing")], async (u) => void (await post(u)))).code,
    1: (await run(["--save", "/dev/null/x/drawing"], async (u) => void (await post(u)))).code,
    2: (await run(["--nope"])).code,
    3: (await run([], cancel)).code,
    124: (await run(["--timeout", "1"])).code,
    130: await interrupt(),
  };
  expect(actual).toEqual({ 0: 0, 1: 1, 2: 2, 3: 3, 124: 124, 130: 130 });

  for (const argv of [
    ["--timeout", "0"],
    ["--timeout", "86401"],
    ["--port", "70000"],
    ["--description", "a".repeat(201)],
    ["--description"],
  ]) {
    expect((await run(argv)).code, argv.join(" ")).toBe(2);
  }
});

it("exits 2 on bad arguments, 0 on help and version", async () => {
  const a = makeIO();
  expect(await main(["--nope"], a.io)).toBe(2);
  expect(a.out).toEqual([]);
  const b = makeIO();
  expect(await main(["-h"], b.io)).toBe(0);
  expect(b.out.join("")).toContain("Usage: p2d [options]");
  const c = makeIO();
  expect(await main(["-v"], c.io)).toBe(0);
  expect(c.out.join("")).toBe("9.9.9\n");
});

it.each([
  [["--nope"], "Unknown option: --nope"],
  [["draw"], "Unexpected argument: draw"],
  [["--timeout", "1", "extra"], "Unexpected argument: extra"],
])("%j exits 2 with %s and the usage on stderr", async (argv, message) => {
  const { io, out, err } = makeIO();
  expect(await main(argv, io)).toBe(2);
  expect(out).toEqual([]);
  expect(err.join("")).toBe(`${message}\n\n${USAGE}`);
});

it("writes only drawing.png to $TMPDIR/p2d/<yyyyMMdd-HHmmss>/ by default", async () => {
  const at = new Date(2026, 11, 7, 1, 2, 3);
  const { io, out, url } = makeIO({ now: () => at });
  const done = main([], io);
  await post(await url);
  expect(await done).toBe(0);
  const dir = join(tmpdir(), "p2d", "20261207-010203");
  expect(out.join("")).toBe(`png=${join(dir, "drawing.png")}\nstrokes=1\n`);
  await rm(dir, { recursive: true });
});

it("the built CLI prints the version of path2draw, which ships it as p2d", () => {
  if (!existsSync(join(root, "dist/cli.js"))) throw new Error("run `bun run build` first");
  const path2drawEntry = createRequire(import.meta.url).resolve("path2draw");
  const { version } = JSON.parse(
    readFileSync(new URL("../package.json", pathToFileURL(path2drawEntry)), "utf8"),
  );
  const run = spawnSync(process.execPath, [join(root, "dist/cli.js"), "--version"], {
    encoding: "utf8",
  });
  expect(run.status).toBe(0);
  expect(run.stdout).toBe(`${version}\n`);
});

it("exits 1 when the output folder cannot be written", async () => {
  const { io, url, err } = makeIO();
  const done = main(["--save", "/dev/null/x/drawing"], io);
  const res = await post(await url);
  expect(res.status).toBe(500);
  expect(await done).toBe(1);
  expect(err.join("")).toContain("Failed");
});

describe("--image", () => {
  it.each([
    [
      ["--image", "a.png", "--size", "800x600"],
      "--size and --image cannot be used together: the drawing gets the picture's size",
    ],
    [["--image"], "--image needs a file"],
  ])("%j exits 2 with %s and the usage", async (argv, message) => {
    const { io, out, err } = makeIO();
    expect(await main(argv, io)).toBe(2);
    expect(out).toEqual([]);
    expect(err.join("")).toBe(`${message}\n\n${USAGE}`);
  });

  it.each([
    ["missing.png", undefined, /^Cannot read --image: .*ENOENT/],
    [
      "a.webp",
      Buffer.from("RIFF\x24\0\0\0WEBPVP8 ", "binary"),
      /^--image must be a PNG or JPEG file$/,
    ],
    [
      "a.gif",
      Buffer.from("GIF89a\x10\0\x10\0\0\0\0", "binary"),
      /^--image must be a PNG or JPEG file$/,
    ],
    ["wide.png", pngHeader(16_385, 10), /^--image is too large \(16385x10, /],
    ["many.png", pngHeader(8001, 5000), /^--image is too large \(8001x5000, /],
    [
      "big.png",
      Buffer.concat([pngHeader(100, 100), Buffer.alloc(20 * 1024 * 1024)]),
      /^--image is too large \(100x100, 20\.0 MB; /,
    ],
    [
      "turned.jpg",
      jpegHeader(1440, 900, { before: [exifOrientation(6)] }),
      /^--image has a rotated JPEG; save it upright as a PNG first$/,
    ],
  ])("%s exits 2 with one line and no usage", async (name, bytes, line) => {
    const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
    if (bytes) await writeFile(join(dir, name), bytes);
    const { io, out, err } = makeIO();
    expect(await main(["--image", join(dir, name)], io)).toBe(2);
    expect(out).toEqual([]);
    const text = err.join("");
    expect(text.endsWith("\n")).toBe(true);
    expect(text.trimEnd().split("\n")).toHaveLength(1);
    expect(text.trimEnd()).toMatch(line);
  });

  it("serves the image, takes a drawing and validated PNG of its size, and saves both", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rakugaki-test-"));
    const source = makePng(300, 200, pattern);
    await writeFile(join(dir, "shot.png"), source);
    const out = join(dir, "out");
    const { io, out: stdout, url } = makeIO();
    const done = main(
      ["--image", join(dir, "shot.png"), "--format", "both", "--save", join(out, "drawing")],
      io,
    );
    const full = await url;
    const u = new URL(full);
    expect(u.hostname).toBe("127.0.0.1");

    const image = await fetch(`${u.origin}/image${u.search}`);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await image.arrayBuffer()).equals(source)).toBe(true);
    const config = await (await fetch(`${u.origin}/config${u.search}`)).json();
    expect(config).toEqual({
      width: 300,
      height: 200,
      image: { width: 300, height: 200, type: "image/png" },
    });

    expect((await post(full)).status).toBe(400);
    const marks =
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><path d="M0 100L300 100" fill="none" stroke="#c81e1e" stroke-width="6"/></svg>';
    expect((await post(full, marks)).status).toBe(400);
    const composed = makePng(300, 200, (x, y) =>
      y >= 97 && y <= 103 ? [0xc8, 0x1e, 0x1e, 255] : pattern(x, y),
    );
    expect((await post(full, marks, composed)).status).toBe(200);
    expect(await done).toBe(0);
    expect(stdout.join("")).toBe(
      `png=${join(out, "drawing.png")}\nsvg=${join(out, "drawing.svg")}\nstrokes=1\n`,
    );
    expect(readFileSync(join(out, "drawing.svg"), "utf8")).toBe(marks);

    const png = decodePng(readFileSync(join(out, "drawing.png")));
    const original = decodePng(source);
    expect([png.width, png.height]).toEqual([300, 200]);
    expect(pixelOf(png, 150, 100)).toEqual([0xc8, 0x1e, 0x1e, 255]);
    for (const [x, y] of [
      [0, 0],
      [299, 0],
      [17, 50],
      [123, 150],
      [299, 199],
    ] as const) {
      expect(pixelOf(png, x, y), `${x},${y}`).toEqual(pixelOf(original, x, y));
    }
  });
});

it("stamp is yyyyMMdd-HHmmss in local time", () => {
  expect(stamp(new Date(2026, 11, 5, 3, 4, 9))).toBe("20261205-030409");
});

it("the built CLI exits 130 on a real SIGINT and prints no stdout", async () => {
  if (!existsSync(join(root, "dist/cli.js"))) throw new Error("run `bun run build` first");
  const child = spawn(process.execPath, [join(root, "dist/cli.js")], { stdio: "pipe" });
  let stdout = "";
  child.stdout.on("data", (d) => {
    stdout += String(d);
  });
  await new Promise<void>((resolve) => {
    child.stderr.on("data", (d) => {
      if (String(d).includes("url=")) resolve();
    });
  });
  child.kill("SIGINT");
  const code = await new Promise<number | null>((r) => child.on("exit", r));
  expect(code).toBe(130);
  expect(stdout).toBe("");
});
