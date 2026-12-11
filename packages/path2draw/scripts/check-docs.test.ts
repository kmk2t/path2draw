import { describe, expect, it } from "vitest";
// @ts-expect-error the script has no types
import { checkDocs } from "./check-docs.mjs";

type Repo = { texts: Record<string, string>; files: string[] };

const fence = (lang: string, name: string, body: string) =>
  `\`\`\`${lang} example=${name}\n${body}\`\`\``;

const OWN_UI = 'import { draw } from "path2draw";\n\ndraw(canvas);\n';
const UI_QUICK_START =
  'import { mountDrawingApp } from "path2draw/ui";\n\nmountDrawingApp(document.querySelector("#app")!);\n';
const UI_DATA = 'import { draw } from "path2draw";\n';

const ROOT_README = `# path2draw

Hand drawing on a \`<canvas>\`.

${fence("ts", "own-ui", OWN_UI)}

See [the site](https://kmk2t.github.io/path2draw/) and [install](packages/path2draw/docs/install.md).

## Basic usage

## Just drawing, with your own UI

## The full drawing app

## Examples

- [basic](https://kmk2t.github.io/path2draw/examples/basic/) ([source](demo/examples/basic))

## Command line: \`p2d\`

\`\`\`sh
p2d
\`\`\`

## Entry points

## Docs

[UI](packages/path2draw/docs/ui.md#options-you-will-want-first)

## License

## Development
`;

const UI = `# The app

${fence("ts", "ui-quick-start", UI_QUICK_START)}

## Options you will want first

- **\`storageKey\`**
- **\`onChange\`**
- **\`lang\`**

## All options

${fence("ts", "ui-data", UI_DATA)}
`;

const INSTALL = `# Install

\`\`\`sh
npm install path2draw
\`\`\`
`;

/** The examples about a type, which import that type. */
const TYPE_EXAMPLES = {
  "path-style": 'import { draw, type PathStyle } from "path2draw";\n',
  "ui-dialog": 'import type { DrawingData } from "path2draw";\n',
  "ui-own-tool": 'import { mountDrawingApp, type AppTool } from "path2draw/ui";\n',
};
const RECIPES = `# Recipes\n\n${Object.entries(TYPE_EXAMPLES)
  .map(([name, body]) => fence("ts", name, body))
  .join("\n\n")}\n`;

function repo(): Repo {
  const texts: Record<string, string> = {
    "../../README.md": ROOT_README,
    "README.md": `# path2draw\n\n${fence("ts", "own-ui", OWN_UI)}\n`,
    "docs/api.md": "# API\n",
    "docs/ui.md": UI,
    "docs/recipes.md": RECIPES,
    "docs/install.md": INSTALL,
    "docs/comparison.md": "# Comparison\n\n| a | b |\n| - | - |\n| 1 | 2 |\n",
    "CHANGELOG.md": "# Changelog\n",
    "../../CONTRIBUTING.md": "# Contributing\n",
    "../../SECURITY.md": "# Security\n",
  };
  const examples: [name: string, body: string][] = [
    ["own-ui", OWN_UI],
    ["ui-quick-start", UI_QUICK_START],
    ["ui-data", UI_DATA],
    ...Object.entries(TYPE_EXAMPLES),
  ];
  for (const [name, body] of examples) {
    texts[`docs/snippets/${name}.ts`] = body;
    texts[`docs/snippets/${name}.browser.test.ts`] = `await import("./${name}.ts");\n`;
  }
  const files = [
    ...Object.keys(texts),
    "../../demo/examples/basic/index.html",
    "../../demo/examples/react/index.html",
  ];
  return { texts, files };
}

/** The problems of the repository after `change`. */
function problems(change: (r: Repo) => void = () => {}): string[] {
  const r = repo();
  change(r);
  return checkDocs(r);
}

const edit = (r: Repo, file: string, from: string | RegExp, to: string) => {
  const text = r.texts[file] as string;
  const changed = text.replace(from, to);
  if (changed === text) throw new Error(`${file} has no ${from}`);
  r.texts[file] = changed;
};
const remove = (r: Repo, file: string) => {
  delete r.texts[file];
  r.files = r.files.filter((f) => f !== file);
};

it("finds nothing wrong in a repository that keeps every rule", () => {
  expect(problems()).toEqual([]);
});

describe("README and docs code examples", () => {
  it("every code block has an example=<name> tag (shell and configuration blocks are exempt)", () => {
    expect(
      problems((r) =>
        edit(r, "docs/api.md", "# API\n", "# API\n\n```ts\nx\n```\n\n```json\n{}\n```\n"),
      ),
    ).toEqual(["docs/api.md: the code block ```ts has no example=<name> tag"]);
  });

  describe("the blocks and the docs/snippets files match one to one, with the same text", () => {
    it("fails when a block differs from its file by one line", () => {
      expect(problems((r) => edit(r, "README.md", "draw(canvas);", "draw(other);"))).toEqual([
        "README.md: the block of own-ui.ts is not the text of docs/snippets/own-ui.ts",
      ]);
    });

    it("fails when a file has no block, or a block no file", () => {
      expect(
        problems((r) => {
          r.texts["docs/snippets/extra.ts"] = "";
          r.files.push("docs/snippets/extra.ts");
        }),
      ).toEqual(["docs/snippets/extra.ts is in no example=<name> block"]);
      expect(problems((r) => remove(r, "docs/snippets/ui-data.ts"))).toEqual([
        "docs/ui.md: docs/snippets/ui-data.ts does not exist",
      ]);
    });

    it("fails when two blocks have the same name", () => {
      expect(
        problems((r) =>
          edit(r, "docs/api.md", "# API\n", `# API\n\n${fence("ts", "own-ui", OWN_UI)}\n`),
        ),
      ).toEqual(["docs/api.md: own-ui.ts appears twice"]);
    });
  });

  describe("the examples import no type of path2draw, only these functions (but the examples about a type import that type)", () => {
    it("fails on a type, and on a function that is not in the list", () => {
      const change = (body: string) => (r: Repo) => {
        edit(r, "docs/ui.md", UI_DATA, body);
        r.texts["docs/snippets/ui-data.ts"] = body;
      };
      expect(problems(change('import type { Drawing } from "path2draw";\n'))).toEqual([
        "ui-data.ts: imports a type of path2draw",
      ]);
      expect(problems(change('import { draw, sortedShapes } from "path2draw";\n'))).toEqual([
        "ui-data.ts: imports sortedShapes",
      ]);
    });

    it("fails when an example about a type does not import it", () => {
      const body = 'import { draw } from "path2draw";\n';
      expect(
        problems((r) => {
          edit(r, "docs/recipes.md", TYPE_EXAMPLES["path-style"], body);
          r.texts["docs/snippets/path-style.ts"] = body;
        }),
      ).toEqual(["path-style.ts: has no type PathStyle"]);
    });
  });

  describe("every example has a browser test next to it, which loads it", () => {
    it("fails when the test is missing", () => {
      expect(problems((r) => remove(r, "docs/snippets/ui-data.browser.test.ts"))).toEqual([
        "docs/snippets/ui-data.ts has no ui-data.browser.test.ts",
      ]);
    });

    it("fails when the test loads another example", () => {
      expect(
        problems((r) => {
          r.texts["docs/snippets/ui-data.browser.test.ts"] = 'await import("./own-ui.ts");\n';
        }),
      ).toEqual(["docs/snippets/ui-data.browser.test.ts does not load ./ui-data.ts"]);
    });
  });

  it("no page names the types inside (the scene, its patches and its store)", () => {
    expect(problems((r) => edit(r, "docs/api.md", "# API\n", "# API\n\nThe Scene.\n"))).toEqual([
      "docs/api.md: names Scene, a type inside path2draw",
    ]);
    expect(problems((r) => edit(r, "docs/api.md", "# API\n", "# API\n\nThe scene.\n"))).toEqual([]);
  });
});

describe("the README", () => {
  it("has these sections only, and 190 lines at most", () => {
    expect(problems((r) => edit(r, "../../README.md", "## License\n", "## Licence\n"))).toEqual([
      expect.stringContaining("../../README.md: the sections are"),
    ]);
    expect(
      problems((r) =>
        edit(r, "../../README.md", "## Development\n", `## Development\n${"\n".repeat(200)}`),
      ),
    ).toEqual([expect.stringMatching(/^\.\.\/\.\.\/README\.md: \d+ lines, more than 190$/)]);
  });

  describe("says what it does, shows the first example and links to the docs within its first 40 lines", () => {
    it("fails when the third line does not say what it does", () => {
      expect(problems((r) => edit(r, "../../README.md", "Hand drawing", "Drawing"))).toEqual([
        expect.stringContaining("line 3 does not say what it does"),
      ]);
    });

    it("fails when the first example is after line 40, or longer than 5 lines", () => {
      expect(
        problems((r) =>
          edit(r, "../../README.md", "\n\n```ts example", `${"\n".repeat(40)}\`\`\`ts example`),
        ),
      ).toContain("../../README.md: no own-ui example in the first 40 lines");
      const long = `${OWN_UI}${"draw(canvas);\n".repeat(3)}`;
      expect(
        problems((r) => {
          for (const file of ["../../README.md", "README.md"]) edit(r, file, OWN_UI, long);
          r.texts["docs/snippets/own-ui.ts"] = long;
        }),
      ).toEqual(["../../README.md: the own-ui example is longer than 5 lines"]);
    });

    it("fails when the link to the site or to install.md is missing", () => {
      expect(
        problems((r) =>
          edit(r, "../../README.md", "[the site](https://kmk2t.github.io/path2draw/)", ""),
        ),
      ).toEqual([
        "../../README.md: no link ](https://kmk2t.github.io/path2draw/) in the first 40 lines",
      ]);
    });
  });

  it("links to every example page and its source (but the React one)", () => {
    expect(problems((r) => r.files.push("../../demo/examples/zoom/index.html"))).toEqual([
      "../../README.md: no link (https://kmk2t.github.io/path2draw/examples/zoom/)",
      "../../README.md: no link ([source](demo/examples/zoom))",
    ]);
  });

  it("says nothing about tokens: that is in docs/install.md", () => {
    expect(
      problems((r) => edit(r, "../../README.md", "## License\n", "## License\n\nSet a token.\n")),
    ).toEqual(["../../README.md: says something about tokens (that is in docs/install.md)"]);
  });
});

describe("docs/install.md", () => {
  it("starts with the install from npm", () => {
    expect(
      problems((r) =>
        edit(r, "docs/install.md", "# Install\n", "# Install\n\n```sh\nnpm login\n```\n"),
      ),
    ).toEqual([expect.stringContaining("does not start with the install from npm")]);
  });
});

describe("the first example of docs/ui.md", () => {
  it("is one import of mountDrawingApp and one call of it, with no options", () => {
    const withOptions = UI_QUICK_START.replace("!)", '!, { lang: "ja" })');
    expect(
      problems((r) => {
        edit(r, "docs/ui.md", UI_QUICK_START, withOptions);
        r.texts["docs/snippets/ui-quick-start.ts"] = withOptions;
      }),
    ).toEqual([expect.stringContaining("the first example is not one import of mountDrawingApp")]);
  });

  it("comes before the options, and the three options to know first come right after it", () => {
    expect(problems((r) => edit(r, "docs/ui.md", "- **`onChange`**\n", ""))).toEqual([
      'docs/ui.md: "Options you will want first" has no onChange',
    ]);
    expect(
      problems((r) => {
        edit(r, "docs/ui.md", "## Options you will want first\n", "");
        edit(
          r,
          "docs/ui.md",
          "## All options\n",
          "## All options\n\n## Options you will want first\n",
        );
      }),
    ).toEqual([
      expect.stringContaining("the order is not"),
      'docs/ui.md: "Options you will want first" has no storageKey',
      'docs/ui.md: "Options you will want first" has no onChange',
      'docs/ui.md: "Options you will want first" has no lang',
    ]);
  });
});

describe("docs/ui.md", () => {
  it("imports the app from path2draw/ui only, never from a package of its own", () => {
    expect(
      problems((r) => {
        edit(r, "docs/ui.md", UI_DATA, 'import { draw } from "path2draw-ui";\n');
        r.texts["docs/snippets/ui-data.ts"] = 'import { draw } from "path2draw-ui";\n';
      }),
    ).toEqual([
      "docs/ui.md: imports from path2draw-ui",
      "docs/ui.md: never imports from path2draw",
      "docs/ui.md: names a package path2draw-ui",
    ]);
  });
});

describe("README and docs", () => {
  it("have no table cell longer than 200 characters", () => {
    expect(
      problems((r) => edit(r, "docs/comparison.md", "| 1 |", `| ${"x".repeat(201)} |`)),
    ).toEqual([expect.stringContaining("docs/comparison.md: a table cell of 201 characters")]);
    expect(
      problems((r) => edit(r, "docs/comparison.md", "| 1 |", `| ${"x".repeat(200)} |`)),
    ).toEqual([]);
  });

  it("link to files and headings that exist", () => {
    expect(
      problems((r) =>
        edit(r, "docs/api.md", "# API\n", "# API\n\n[a](./missing.md) [b](ui.md#all-options)\n"),
      ),
    ).toEqual(["docs/api.md: ./missing.md does not exist"]);
    expect(
      problems((r) => edit(r, "docs/api.md", "# API\n", "# API\n\n[a](ui.md#no-such-heading)\n")),
    ).toEqual(["docs/api.md: no heading for ui.md#no-such-heading"]);
    expect(
      problems((r) =>
        edit(r, "../../CONTRIBUTING.md", "\n", "\n[a](packages/path2draw/docs/nothing.md)\n"),
      ),
    ).toEqual(["../../CONTRIBUTING.md: packages/path2draw/docs/nothing.md does not exist"]);
  });
});
