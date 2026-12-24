import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  comparePackage,
  directions,
  keyParts,
  releaseLabels,
  render,
  unionOf,
  // @ts-expect-error the script has no types
} from "./release-labels.mjs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const surface = read("../docs/reference/surface.md");
const pkg = read("../package.json");
const now = { surface, pkg };
const fitOption =
  'path2draw:DrawOptions.fit property?: "contain" | "width" | { readonly width: number; }';

type Change = { label: string | undefined; text: string };
type Result = { labels: string[]; changes: Change[]; notes: string[] };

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
      "./surface-parse.mjs"
    );
    const ways = directions(parseSurface(surface));
    const of = (key: string) => [...(ways.get(key) ?? [])].sort();
    expect(of("path2draw:DrawOptions")).toEqual(["in"]);
    expect(of("path2draw:ShapeSelection")).toEqual(["out"]);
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
        `-${fitOption}`,
        'path2draw:DrawOptions.fit property?: "width" | { readonly width: number; } | "contain"',
      ),
    });
    expect(reordered.changes).toEqual([]);
  });

  it("adds no label for an optional option, argument or accepted value", () => {
    const result = labelsOf({
      surface: edit(
        surface,
        "path2draw:DrawOptions.smooth property?: boolean",
        `-${fitOption}`,
        `${fitOption} | "height"`,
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
      [`-${fitOption}`, 'path2draw:DrawOptions.fit property?: "contain"'],
      [
        "-path2draw:ShapeSelection.bounds property readonly: DOMRectReadOnly | null",
        "path2draw:ShapeSelection.bounds property readonly: DOMRectReadOnly | null | undefined",
      ],
      [
        "-path2draw:Drawing.color property: string",
        "path2draw:Drawing.color property readonly: string",
      ],
      [
        "-path2draw:shapeAt() returns: ShapeData | undefined",
        "path2draw:shapeAt() returns: ShapeData | null | undefined",
      ],
    ];
    for (const lines of cases) {
      const result = labelsOf({ surface: edit(surface, ...lines) });
      expect(result.labels, lines.join(" / ")).toEqual(["breaking-change"]);
    }
  });

  it("labels a wider type of a property that users read and set breaking-change", () => {
    const wider = labelsOf({
      surface: edit(
        surface,
        "-path2draw:Drawing.color property: string",
        "path2draw:Drawing.color property: string | null",
      ),
    });
    expect(wider.changes).toEqual([
      {
        label: "breaking-change",
        text: "`path2draw:Drawing.color`: the type changed from `string` to `string | null`",
      },
    ]);
    const widerAndSettable = labelsOf({
      surface: edit(
        surface,
        "-path2draw:Drawing.width property readonly: number",
        "path2draw:Drawing.width property: number | null",
      ),
    });
    expect(widerAndSettable.labels).toEqual(["new-feature", "breaking-change"]);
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

describe("the package", () => {
  const side = (change: (p: { name: string; exports: object; bin?: object }) => void) => {
    const p = JSON.parse(pkg);
    change(p);
    return { pkg: p };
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
      side((p) => {
        p.bin = { p2s: "bin/p2s.js" };
      }),
      side((p) => {
        p.exports = { ".": {} };
      }),
    );
    expect(removed).toEqual([
      { label: "breaking-change", text: "`path2draw/agent`: the import was removed" },
      { label: "breaking-change", text: "`path2draw/animate`: the import was removed" },
      {
        label: "breaking-change",
        text: "`path2draw/drawing-2.schema.json`: the import was removed",
      },
      { label: "breaking-change", text: "`path2draw/room`: the import was removed" },
      { label: "breaking-change", text: "`path2draw/trace`: the import was removed" },
      { label: "breaking-change", text: "`path2draw/ui`: the import was removed" },
      { label: "breaking-change", text: "`p2s`: the command was removed" },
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
          {
            label: undefined,
            text: "`path2draw:DrawOptions.width`: a new optional property (no label)",
          },
        ],
        notes: [],
      },
      "Release labels",
    );
    expect(text).toContain(
      "Labels: new-feature\n\nnew-feature:\n- `path2draw:rotateTool`: a new function",
    );
    expect(text).toContain(
      "No label:\n- `path2draw:DrawOptions.width`: a new optional property (no label)",
    );
  });
});
