import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  comparePackage,
  directions,
  keyParts,
  readP2d,
  releaseLabels,
  render,
  unionOf,
  // @ts-expect-error the script has no types
} from "./release-labels.mjs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const surface = read("../docs/reference/surface.md");
const pkg = read("../package.json");
const readme = read("../../../README.md");
const now = { surface, pkg, readme };

type Change = { label: string | undefined; text: string };
type Result = { labels: string[]; changes: Change[]; notes: string[] };

/** The surface with lines added (a line) or removed (a line with "-" before it). */
function edit(text: string, ...lines: string[]) {
  let out = text;
  for (const line of lines) {
    if (line.startsWith("-")) {
      const old = line.slice(1);
      if (!out.includes(`\n${old}\n`)) throw new Error(`no line ${old}`);
      out = out.replace(`\n${old}\n`, "\n");
    } else {
      out = out.replace("```text\n", `\`\`\`text\n${line}\n`);
    }
  }
  return out;
}

const labelsOf = (after: Partial<typeof now>): Result => releaseLabels(now, { ...now, ...after });

describe("keyParts and unionOf", () => {
  it("reads the parts of a key", () => {
    expect(keyParts("path2draw:draw(2)")).toMatchObject({
      item: "path2draw:draw",
      owner: undefined,
      param: "2",
    });
    expect(keyParts("path2draw:Drawing.addEventListener#2()")).toMatchObject({
      item: "path2draw:Drawing.addEventListener#2",
      owner: "path2draw:Drawing",
      overload: true,
      returns: true,
    });
    expect(keyParts("path2draw/ui:DrawingAppDialogOptions[extends]")).toMatchObject({
      item: "path2draw/ui:DrawingAppDialogOptions",
      heritage: "extends",
    });
  });

  it("splits a union at its top level only, in order", () => {
    expect(unionOf('"width" | "contain"')).toEqual(['"contain"', '"width"']);
    expect(unionOf("number | ((event: PointerEvent) => number)")).toEqual([
      "((event: PointerEvent) => number)",
      "number",
    ]);
    expect(unionOf('readonly ("svg" | "png")[] | boolean')).toEqual([
      "boolean",
      'readonly ("svg" | "png")[]',
    ]);
    expect(unionOf('"a|b" | Map<string, number | null>')).toEqual([
      '"a|b"',
      "Map<string, number | null>",
    ]);
  });
});

describe("directions", () => {
  it("tells the types that users pass from the ones path2draw gives", async () => {
    const { parseSurface } = await import(
      // @ts-expect-error the script has no types
      "./api-surface.mjs"
    );
    const ways = directions(parseSurface(surface));
    const of = (key: string) => [...(ways.get(key) ?? [])].sort();
    expect(of("path2draw:DrawOptions")).toEqual(["in"]);
    expect(of("path2draw:PathInfo")).toEqual(["out"]);
    expect(of("path2draw:Drawing")).toEqual(["out"]);
    expect(of("path2draw:DrawingData")).toEqual(["in", "out"]);
    expect(of("path2draw:Tool")).toEqual(["in", "out"]);
    expect(of("path2draw/ui:Labels")).toEqual(["in?"]);
  });
});

describe("the library", () => {
  it("finds nothing when nothing changed, or only the order of a union", () => {
    expect(labelsOf({}).changes).toEqual([]);
    const reordered = labelsOf({
      surface: edit(
        surface,
        '-path2draw:DrawOptions.fit property?: "contain" | "width"',
        'path2draw:DrawOptions.fit property?: "width" | "contain"',
      ),
    });
    expect(reordered.changes).toEqual([]);
  });

  it("adds no label for an optional option, argument or accepted value", () => {
    const result = labelsOf({
      surface: edit(
        surface,
        "path2draw:DrawOptions.smooth property?: boolean",
        '-path2draw:DrawOptions.fit property?: "contain" | "width"',
        'path2draw:DrawOptions.fit property?: "contain" | "width" | "height"',
        "path2draw:Drawing.toSVG(2) param pretty?: boolean",
        "path2draw/ui:Labels.rotate property readonly: string",
      ),
    });
    expect(result.labels).toEqual([]);
    expect(result.changes.map((c: Change) => c.text)).toEqual([
      expect.stringContaining("`path2draw/ui:Labels.rotate`: a new optional property"),
      expect.stringContaining("`path2draw:DrawOptions.fit`: the type changed"),
      expect.stringContaining("`path2draw:DrawOptions.smooth`: a new optional property"),
      expect.stringContaining("`path2draw:Drawing.toSVG(2)`: a new optional parameter"),
    ]);
  });

  it("labels a new export, import or method of what path2draw gives new-feature", () => {
    const result = labelsOf({
      surface: edit(
        surface,
        "path2draw:rotateTool function",
        "path2draw:rotateTool() returns: Tool",
        "path2draw:Drawing.rotate method",
        "path2draw:Drawing.rotate(1) param angle: number",
        "path2draw:Drawing.rotate() returns: void",
      ),
    });
    expect(result.labels).toEqual(["new-feature"]);
    expect(result.changes.map((c: Change) => c.text)).toEqual([
      "`path2draw:Drawing.rotate`: a new method of a type that path2draw gives",
      "`path2draw:rotateTool`: a new function",
    ]);
  });

  it("labels what removes, renames, requires or narrows breaking-change", () => {
    const cases = [
      ["-path2draw:DrawOptions.color property?: string"],
      ["path2draw:DrawOptions.scale property: number"],
      [
        "-path2draw:DrawOptions.width property?: number",
        "path2draw:DrawOptions.width property: number",
      ],
      [
        "-path2draw:draw(2) param options?: DrawOptions",
        "path2draw:draw(2) param options: DrawOptions",
      ],
      ["path2draw:draw(3) param mode: string"],
      [
        '-path2draw:DrawOptions.fit property?: "contain" | "width"',
        'path2draw:DrawOptions.fit property?: "contain"',
      ],
      [
        "-path2draw:PathInfo.hidden property readonly: boolean",
        'path2draw:PathInfo.hidden property readonly: boolean | "partly"',
      ],
      [
        "-path2draw:Drawing.color property: string",
        "path2draw:Drawing.color property readonly: string",
      ],
      [
        "-path2draw:Drawing.get() returns: PathInfo | undefined",
        "path2draw:Drawing.get() returns: PathInfo | null | undefined",
      ],
    ];
    for (const lines of cases) {
      const result = labelsOf({ surface: edit(surface, ...lines) });
      expect(result.labels, lines.join(" / ")).toEqual(["breaking-change"]);
    }
  });

  it("labels a function renamed both: the new name is new, the old one is gone", () => {
    const result = labelsOf({
      surface: edit(
        surface,
        "-path2draw:penTool function",
        "-path2draw:penTool(1) param options?: PenToolOptions",
        "-path2draw:penTool() returns: Tool",
        "path2draw:brushTool function",
        "path2draw:brushTool(1) param options?: PenToolOptions",
        "path2draw:brushTool() returns: Tool",
      ),
    });
    expect(result.labels).toEqual(["new-feature", "breaking-change"]);
    expect(result.changes.map((c: Change) => c.text)).toEqual([
      "`path2draw:brushTool`: a new function",
      "`path2draw:penTool`: removed",
    ]);
  });

  it("does not compare the library when a side has no surface page", () => {
    const result = releaseLabels({ ...now, surface: undefined }, now);
    expect(result.changes).toEqual([]);
    expect(result.notes).toEqual([
      "the library was not compared: the base has no packages/path2draw/docs/reference/surface.md",
    ]);
  });
});

describe("the package and p2d", () => {
  it("reads the options and exit codes of p2d from the README", () => {
    const { options, exitCodes } = readP2d(readme);
    expect(options.get("--description")).toBe(true);
    expect(options.get("--open")).toBe(false);
    expect(options.get("-h")).toBe(false);
    expect([...exitCodes]).toEqual([0, 1, 2, 3, 124, 130]);
  });

  const side = (
    change: (p: { name: string; exports: object; bin: object }) => void,
    text = readme,
  ) => {
    const p = JSON.parse(pkg);
    change(p);
    return { pkg: p, p2d: readP2d(text) };
  };
  const base = side(() => {});

  it("labels a new import or command new-feature, and a removed one breaking-change", () => {
    const added = comparePackage(
      base,
      side((p) => {
        p.exports = { ...p.exports, "./svg": "./dist/svg.js" };
        p.bin = { ...p.bin, p2s: "bin/p2s.js" };
      }),
    );
    expect(added).toEqual([
      { label: "new-feature", text: "`path2draw/svg`: a new import" },
      { label: "new-feature", text: "`p2s`: a new command" },
    ]);
    const removed = comparePackage(
      base,
      side((p) => {
        p.exports = { ".": {} };
        p.bin = {};
      }),
    );
    expect(removed.map((c: Change) => c.label)).toEqual(["breaking-change", "breaking-change"]);
  });

  it("adds no label for a new option of p2d, and breaking-change for a removed one or an exit code", () => {
    const newOption = readme.replace("| `--open`  ", "| `--quiet`, `--open`  ");
    expect(
      comparePackage(
        base,
        side(() => {}, newOption),
      ),
    ).toEqual([{ label: undefined, text: "`p2d --quiet`: a new option (no label)" }]);
    const changed = readme
      .replace("`--open`", "`--open <browser>`")
      .replace("| `--port <n>`  ", "| `--listen <n>`")
      .replace("| 124  |", "| 125  |");
    expect(
      comparePackage(
        base,
        side(() => {}, changed),
      ),
    ).toEqual([
      { label: undefined, text: "`p2d --listen`: a new option (no label)" },
      { label: "breaking-change", text: "`p2d --port`: the option was removed" },
      { label: "breaking-change", text: "`p2d --open`: takes a value now" },
      { label: "breaking-change", text: "`p2d`: a new exit code 125" },
      { label: "breaking-change", text: "`p2d`: the exit code 124 was removed" },
    ]);
  });
});

describe("render", () => {
  it("lists the changes under their label", () => {
    const text = render(
      {
        labels: ["new-feature"],
        changes: [
          { label: "new-feature", text: "`path2draw:rotateTool`: a new function" },
          { label: undefined, text: "`p2d --quiet`: a new option (no label)" },
        ],
        notes: [],
      },
      "Release labels",
    );
    expect(text).toContain(
      "Labels: new-feature\n\nnew-feature:\n- `path2draw:rotateTool`: a new function",
    );
    expect(text).toContain("No label:\n- `p2d --quiet`: a new option (no label)");
  });
});
