import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error the script has no types
import { collectLinks, exampleUses, renderEntry, renderIndex, undocumented } from "./api-docs.mjs";

const content = (text: string) => ({ kind: "Content", text });

const model = {
  kind: "Package",
  docComment: "/**\n * Draws things. More about it.\n *\n * @packageDocumentation\n */\n",
  members: [
    {
      kind: "EntryPoint",
      members: [
        {
          kind: "Function",
          name: "draw",
          docComment:
            "/**\n * Draws a line: see {@link Options.width} and {@link Other}.\n *\n * @param options - What to draw,\n * and how.\n *\n * @returns The line\n *\n * @throws\n *\n * `TypeError` if it cannot\n *\n * @throws\n *\n * `RangeError` if it is too long\n *\n * @public\n */\n",
          excerptTokens: [
            content("declare function draw(options?: "),
            content("Options"),
            content("): void;"),
          ],
        },
        {
          kind: "Interface",
          name: "Options",
          docComment: "/**\n * What {@link draw} takes.\n */\n",
          excerptTokens: [content("interface Options ")],
          members: [
            {
              kind: "PropertySignature",
              name: "width",
              isOptional: true,
              docComment: "/**\n * The width.\n *\n * Default 2\n */\n",
              excerptTokens: [content("width?: "), content('number | "thin"'), content(";")],
              propertyTypeTokenRange: { startIndex: 1, endIndex: 2 },
            },
          ],
        },
        {
          kind: "Interface",
          name: "Pad",
          docComment: "/**\n * A pad.\n */\n",
          excerptTokens: [content("interface Pad ")],
          members: [
            {
              kind: "MethodSignature",
              name: "on",
              docComment: "/**\n * Hears `change`.\n */\n",
              excerptTokens: [content('on(type: "change"): void;')],
            },
            {
              kind: "MethodSignature",
              name: "on",
              docComment: "/**\n * Hears anything else.\n */\n",
              excerptTokens: [content("on(type: string): void;")],
            },
            {
              kind: "PropertySignature",
              name: "size",
              isOptional: false,
              docComment: "",
              excerptTokens: [content("readonly size: "), content("number"), content(";")],
              propertyTypeTokenRange: { startIndex: 1, endIndex: 2 },
            },
          ],
        },
        {
          kind: "Variable",
          name: "words",
          docComment: "/**\n * The words.\n */\n",
          excerptTokens: [content("words: "), content("string[]")],
        },
      ],
    },
  ],
};
const entry = { importName: "pkg/pad", page: "pad.md" };
const links = new Map([
  ["draw", "pad.md"],
  ["Options", "pad.md"],
  ["Pad", "pad.md"],
  ["words", "pad.md"],
  ["Other", "other.md"],
]);

describe("the pages of docs/reference/ (api-docs.mjs)", () => {
  const page: string = renderEntry(entry, model, links);

  it("starts with the import, what the entry is for, and a table of its names with their first sentence", () => {
    expect(page).toMatch(/^# `pkg\/pad`\n/);
    expect(page).toContain('import { … } from "pkg/pad";');
    expect(page).toContain("Draws things. More about it.");
    expect(page).not.toContain("@packageDocumentation");
    expect(page).toContain("| [`draw`](#draw) | Draws a line. |");
    expect(page).toContain("| [`Options`](#options) | What [`draw`](#draw) takes. |");
    expect(page).toContain("| [`words`](#words) | The words. |");
  });

  it("gives a function its signature, its text, its parameters, what it returns and what it throws", () => {
    expect(page).toContain("### `draw`\n\n```ts\nfunction draw(options?: Options): void;\n```");
    expect(page).toContain("| `options` | What to draw, and how. |");
    expect(page).toContain("**Returns:** The line");
    expect(page).toContain(
      "**Throws:**\n\n- `TypeError` if it cannot\n- `RangeError` if it is too long",
    );
    expect(page).not.toContain("@public");
  });

  it("links {@link} to the heading of the name or member, on this page or on the page of another entry", () => {
    expect(page).toContain("see [`Options.width`](#options) and [`Other`](other.md#other).");
    const collected = collectLinks([
      { ...entry, model },
      {
        importName: "pkg/other",
        page: "other.md",
        model: {
          members: [
            {
              members: [
                {
                  kind: "Interface",
                  name: "Other",
                  members: [
                    { kind: "MethodSignature", name: "reset" },
                    { kind: "PropertySignature", name: "value" },
                  ],
                },
              ],
            },
          ],
        },
      },
    ]);
    const memberModel = {
      ...model,
      docComment:
        "/**\n * See {@link Options.width}, {@link Pad.on}, {@link Pad#size}, {@link Other.reset}.\n */\n",
    };
    const rendered: string = renderEntry(entry, memberModel, collected);
    expect(rendered).toContain(
      "See [`Options.width`](#options), [`Pad.on`](#padon), [`Pad#size`](#padsize), [`Other.reset`](other.md#otherreset).",
    );
  });

  it("lists an interface of properties as a table, with the | of a type escaped", () => {
    expect(page).toContain("```ts\ninterface Options { … }\n```");
    expect(page).toContain('| `width?` | `number \\| "thin"` | The width.<br><br>Default 2 |');
  });

  it("gives an interface with methods a heading for each member, and the overloads of a method together", () => {
    expect(page).toContain(
      '#### `Pad.on`\n\n```ts\non(type: "change"): void;\non(type: string): void;\n```\n\nHears `change`.\n\nHears anything else.',
    );
    expect(page).toContain("#### `Pad.size`\n\n```ts\nreadonly size: number;\n```");
  });

  it("writes a constant as a const", () => {
    expect(page).toContain("### `words`\n\n```ts\nconst words: string[];\n```");
  });

  it("tells which names have no doc comment", () => {
    expect(undocumented(model)).toEqual(["Pad.size"]);
  });

  it("makes an index with every entry, the number of its names and a link to each", () => {
    const index: string = renderIndex([{ ...entry, model }], links);
    expect(index).toContain("| [`pkg/pad`](pad.md) | 4 | Draws things. |");
    expect(index).toContain("Functions: [`draw`](pad.md#draw)");
    expect(index).toContain("Types: [`Options`](pad.md#options), [`Pad`](pad.md#pad)");
    expect(index).toContain("Constants: [`words`](pad.md#words)");
  });

  it("ends with the size, keeping what size-check.mjs wrote between the marks", () => {
    const index: string = renderIndex([{ ...entry, model }], links, {
      "size-pages": "\n\n| a |\n\n",
      "size-app-added": "36 kB",
    });
    expect(index).toContain("## Size");
    expect(index).toContain(
      "<!-- generated:size-pages -->\n\n| a |\n\n<!-- /generated:size-pages -->",
    );
    expect(index).toContain("<!-- generated:size-tools --><!-- /generated:size-tools -->");
    expect(index).toContain(
      "adds <!-- generated:size-app-added -->36 kB<!-- /generated:size-app-added --> of gzip",
    );
  });

  it("puts the remarks of the entry after its summary", () => {
    const withRemarks = {
      ...model,
      docComment:
        "/**\n * Draws things.\n *\n * @remarks\n * Keys and layout.\n *\n * @packageDocumentation\n */\n",
    };
    const page: string = renderEntry(entry, withRemarks, links);
    expect(page.indexOf("Draws things.")).toBeLessThan(page.indexOf("Keys and layout."));
    expect(page.indexOf("Keys and layout.")).toBeLessThan(page.indexOf("```ts"));
  });
});

describe("the example pages that use a name (exampleUses)", () => {
  const uses = exampleUses([
    {
      example: "pen",
      file: "../pen/main.ts",
      text: 'import { draw, type Tool, penTool as pen } from "pkg";\nimport type { App } from "pkg/ui";\n',
      page: true,
    },
    {
      example: "react",
      file: "../react/Board.tsx",
      text: 'import { draw } from "pkg";\n',
      page: false,
    },
  ]);

  it("reads the names of each import, types too, by the entry", () => {
    expect([...uses.keys()].sort()).toEqual(["pkg/ui:App", "pkg:Tool", "pkg:draw", "pkg:penTool"]);
    expect(uses.get("pkg:draw")?.map((use: { example: string }) => use.example)).toEqual([
      "pen",
      "react",
    ]);
  });

  it("links a page to the site and its source, and other code to its file", () => {
    const page: string = renderEntry(
      entry,
      model,
      links,
      new Map([["pkg/pad:draw", uses.get("pkg:draw")]]),
    );
    expect(page).toContain(
      "**Examples:** [pen](https://kmk2t.github.io/path2draw/examples/pen/) ([source](../pen/main.ts)), [react](../react/Board.tsx)",
    );
  });
});

describe("docs/reference/", () => {
  const library = join(import.meta.dirname, "../packages/path2draw");
  const dir = join(import.meta.dirname, "../packages/path2draw/docs/reference");
  // A file of data (the JSON Schema) has no API, so no page
  const exportsOf = Object.keys(
    JSON.parse(readFileSync(join(library, "package.json"), "utf8")).exports,
  ).filter((path) => !path.endsWith(".json"));

  it("has an index, one page for each entry of package.json and the surface, and nothing else", () => {
    const pages = exportsOf.map((path) =>
      path === "." ? "path2draw.md" : `path2draw-${path.slice(2)}.md`,
    );
    expect(readdirSync(dir).sort()).toEqual(["README.md", "surface.md", ...pages].sort());
  });

  it("links only to headings and pages that are there", () => {
    for (const file of readdirSync(dir)) {
      const text = readFileSync(join(dir, file), "utf8");
      for (const [, target] of text.matchAll(/\]\(([^)]+)\)/g)) {
        if (/^https:\/\//.test(target as string)) continue;
        const [path, anchor] = (target as string).split("#");
        const page = path ? join(dir, path) : join(dir, file);
        expect(existsSync(page), `${file} → ${target}`).toBe(true);
        if (!anchor || !page.startsWith(dir)) continue;
        const headings = [...readFileSync(page, "utf8").matchAll(/^#{1,4} `([^`]+)`$/gm)].map((m) =>
          (m[1] as string).toLowerCase().replace(/[^a-z0-9_-]/g, ""),
        );
        expect(headings, `${file} → ${target}`).toContain(anchor);
      }
    }
  });
});
