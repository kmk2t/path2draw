const BLOCK_TAGS = new Set([
  "param",
  "returns",
  "throws",
  "remarks",
  "example",
  "deprecated",
  "see",
  "defaultValue",
]);
const SECTIONS = [
  ["Functions", ["Function"]],
  ["Types", ["Interface", "TypeAlias", "Class"]],
  ["Constants", ["Variable"]],
];

const oneLine = (text) => text.replace(/\s+/g, " ").trim();
const anchorOf = (name) => name.toLowerCase().replace(/[^a-z0-9_-]/g, "");

function parseDoc(raw = "") {
  const lines = raw
    .replace(/^\s*\/\*\*/, "")
    .replace(/\*\/\s*$/, "")
    .split("\n")
    .map((line) => line.replace(/^\s*\* ?/, ""));
  const blocks = [{ tag: "summary", lines: [] }];
  for (const line of lines) {
    const tag = /^@(\w+)\s*(.*)$/.exec(line);
    if (tag && BLOCK_TAGS.has(tag[1])) blocks.push({ tag: tag[1], lines: [tag[2]] });
    else if (!tag) blocks.at(-1).lines.push(line);
  }
  const text = (block) => block.lines.join("\n").trim();
  const all = (name) => blocks.filter((b) => b.tag === name).map(text);
  return {
    summary: text(blocks[0]),
    params: all("param").map((p) => {
      const [, name, rest] = /^(\S+)\s*(?:-\s*)?([\s\S]*)$/.exec(p) ?? [];
      return { name, text: rest ?? "" };
    }),
    returns: all("returns")[0],
    throws: all("throws"),
    remarks: all("remarks"),
    examples: all("example"),
    deprecated: all("deprecated")[0],
  };
}

const firstSentence = (text) => {
  const paragraph = oneLine(text.split(/\n\s*\n/)[0] ?? "");
  const end = /[.:](?=\s|$)/.exec(paragraph);
  return end ? paragraph.slice(0, end.index + 1).replace(/:$/, ".") : paragraph;
};

const hasMemberHeadings = (item) =>
  (item.members ?? []).some((member) => member.kind !== "PropertySignature");

export function collectLinks(entries) {
  const links = new Map();
  for (const { page, model } of entries) {
    for (const item of model.members[0].members) {
      links.set(item.name, page);
      if (hasMemberHeadings(item)) {
        for (const member of item.members ?? []) {
          links.set(`${item.name}.${member.name}`, page);
        }
      }
    }
  }
  return links;
}

function prose(text, page, links) {
  return text.replace(/\{@link\s+([^}|]+?)\s*(?:\|\s*([^}]+?)\s*)?\}/g, (_, target, label) => {
    const normalized = target.replace("#", ".");
    const [name] = target.split(/[.#]/);
    const shown = `\`${label ?? target}\``;
    const memberWhere = links.get(normalized);
    if (memberWhere) {
      return `[${shown}](${memberWhere === page ? "" : memberWhere}#${anchorOf(normalized)})`;
    }
    const where = links.get(name);
    if (!where) return shown;
    return `[${shown}](${where === page ? "" : where}#${anchorOf(name)})`;
  });
}

const cell = (text) =>
  text
    .replace(/\|/g, "\\|")
    .replace(/\n\s*\n/g, "<br><br>")
    .replace(/\n/g, " ");

const tokens = (item, range) =>
  (range ? item.excerptTokens.slice(range.startIndex, range.endIndex) : item.excerptTokens)
    .map((token) => token.text)
    .join("");

const declaration = (item) => {
  const text = tokens(item)
    .replace(/^export\s+/, "")
    .replace(/^declare\s+/, "")
    .trim();
  return item.kind === "Variable" ? `const ${text};`.replace(/;;$/, ";") : text;
};

function details(doc, page, links, depth) {
  const out = [];
  const text = (t) => prose(t, page, links);
  if (doc.deprecated !== undefined) out.push(`**Deprecated.** ${text(doc.deprecated)}`);
  if (doc.summary) out.push(text(doc.summary));
  for (const remark of doc.remarks) out.push(text(remark));
  if (doc.params.length > 0) {
    out.push(
      ["| Parameter | |", "| --- | --- |"]
        .concat(doc.params.map((p) => `| \`${p.name}\` | ${cell(text(p.text))} |`))
        .join("\n"),
    );
  }
  if (doc.returns) out.push(`**Returns:** ${text(doc.returns)}`);
  if (doc.throws.length === 1) out.push(`**Throws:** ${text(doc.throws[0])}`);
  if (doc.throws.length > 1) {
    out.push(
      ["**Throws:**", "", ...doc.throws.map((t) => `- ${text(t).replace(/\n/g, "\n  ")}`)].join(
        "\n",
      ),
    );
  }
  for (const example of doc.examples) out.push(`${"#".repeat(depth)} Example\n\n${example}`);
  return out;
}

function members(item, page, links) {
  const list = item.members ?? [];
  if (list.length === 0) return [];
  if (!hasMemberHeadings(item)) {
    const rows = list.map((member) => {
      const name = `${member.name}${member.isOptional ? "?" : ""}`;
      const type = oneLine(tokens(member, member.propertyTypeTokenRange));
      const doc = parseDoc(member.docComment);
      const text = [doc.summary, ...doc.remarks].filter(Boolean).join("\n\n");
      return `| \`${name}\` | \`${cell(type)}\` | ${cell(prose(text, page, links))} |`;
    });
    return [["| Member | Type | |", "| --- | --- | --- |", ...rows].join("\n")];
  }
  const byName = new Map();
  for (const member of list) {
    if (!byName.has(member.name)) byName.set(member.name, []);
    byName.get(member.name).push(member);
  }
  const out = [];
  for (const [name, overloads] of byName) {
    out.push(`#### \`${item.name}.${name}\``);
    out.push(["```ts", ...overloads.map((member) => tokens(member).trim()), "```"].join("\n"));
    for (const member of overloads)
      out.push(...details(parseDoc(member.docComment), page, links, 5));
  }
  return out;
}

export function undocumented(model) {
  const missing = [];
  for (const item of model.members[0].members) {
    if (!parseDoc(item.docComment).summary) missing.push(item.name);
    for (const member of item.members ?? []) {
      if (!parseDoc(member.docComment).summary) missing.push(`${item.name}.${member.name}`);
    }
  }
  return missing;
}

const SITE = "https://kmk2t.github.io/path2draw/examples/";

/**
 * The example pages that use each name, from the imports of their code (the files are read, not run).
 * @param {{ example: string, file: string, text: string, page: boolean }[]} sources the code of the
 *   examples: the folder of the example, the path of the file from docs/reference/, its text, and
 *   whether it is a page of the site
 * @returns {Map<string, { example: string, file: string, page: boolean }[]>} by `<import>:<name>`
 */
export function exampleUses(sources) {
  const uses = new Map();
  for (const { example, file, text, page } of sources) {
    for (const m of text.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*"([^"]+)"/g)) {
      for (const part of m[1].split(",")) {
        const name = part
          .trim()
          .replace(/^type\s+/, "")
          .split(/\s+as\s+/)[0];
        if (!name) continue;
        const key = `${m[2]}:${name}`;
        const list = uses.get(key) ?? [];
        if (!list.some((use) => use.example === example)) list.push({ example, file, page });
        uses.set(key, list);
      }
    }
  }
  for (const list of uses.values()) list.sort((a, b) => a.example.localeCompare(b.example));
  return uses;
}

function usedIn(list) {
  if (list === undefined || list.length === 0) return undefined;
  const one = ({ example, file, page }) =>
    page ? `[${example}](${SITE}${example}/) ([source](${file}))` : `[${example}](${file})`;
  return `**Examples:** ${list.map(one).join(", ")}`;
}

export function renderEntry(entry, model, links, examples = new Map()) {
  const items = model.members[0].members;
  const { page, importName } = entry;
  const out = [
    `# \`${importName}\``,
    "<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->",
    ...[parseDoc(model.docComment).summary, ...parseDoc(model.docComment).remarks].map((text) =>
      prose(text, page, links),
    ),
    `\`\`\`ts\nimport { … } from "${importName}";\n\`\`\``,
  ];
  const sections = SECTIONS.map(([title, kinds]) => [
    title,
    items.filter((item) => kinds.includes(item.kind)),
  ]).filter(([, list]) => list.length > 0);

  for (const [title, list] of sections) {
    const names = [...new Set(list.map((item) => item.name))];
    const first = (name) => list.find((item) => item.name === name);
    out.push(
      [`| ${title} | |`, "| --- | --- |"]
        .concat(
          names.map(
            (name) =>
              `| [\`${name}\`](#${anchorOf(name)}) | ${cell(prose(firstSentence(parseDoc(first(name).docComment).summary), page, links))} |`,
          ),
        )
        .join("\n"),
    );
  }
  for (const [title, list] of sections) {
    out.push(`## ${title}`);
    const names = [...new Set(list.map((item) => item.name))];
    for (const name of names) {
      const overloads = list.filter((item) => item.name === name);
      out.push(`### \`${name}\``);
      const isInterface = overloads[0].kind === "Interface";
      const head = isInterface
        ? overloads.map(
            (item) =>
              `${tokens(item)
                .replace(/^export\s+/, "")
                .replace(/^declare\s+/, "")
                .trim()} { … }`,
          )
        : overloads.map(declaration);
      out.push(["```ts", ...head, "```"].join("\n"));
      out.push(usedIn(examples.get(`${importName}:${name}`)));
      for (const item of overloads) {
        out.push(...details(parseDoc(item.docComment), page, links, 4));
        out.push(...members(item, page, links));
      }
    }
  }
  return `${out.filter(Boolean).join("\n\n")}\n`;
}

/** The parts of the index that `scripts/size-check.mjs` writes (`bun run docs`), in their order. */
export const SIZE_PARTS = ["size-pages", "size-tools", "size-app-added"];

const SIZE_INTRO =
  "`bun run size` bundles small pages with Vite, minified, and measures them; 1 kB is 1000 bytes. CI fails when a page that imports only `path2draw` has any code or CSS of `path2draw/ui`, and when the gzip of a page is over 100 kB; it warns over 30 kB (70 kB for a page of `path2draw/ui`).";
const SIZE_TOOLS =
  "Each tool is a function of its own, so a page carries only the tools it imports. A tool with an option that picks what it does carries all of it: `eraserTool` has the part eraser whether `part` is used or not, and `shapeTool` has its three shapes.";

const mark = (part, inside) => `<!-- generated:${part} -->${inside}<!-- /generated:${part} -->`;

/**
 * @param {object[]} entries
 * @param {Map<string, string>} links
 * @param {Record<string, string>} sizes what is between the marks of the size parts now (the numbers
 *   of the last `bun run docs`), kept as it is
 */
export function renderIndex(entries, links, sizes = {}) {
  const out = [
    "# Every name of path2draw",
    "<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->",
    "The pages below list every function and type the package exports, with its signature and what its doc comment says, and the example pages that use it. They are made from the public interface of the package (`src/publicInterface.ts`, with `bun run api`), and the checks fail when they are out of date (`bun run api:check`), so they are what the code has. Start with `draw` of `path2draw`, which draws on your canvas with the tools you give it, or `mountDrawingApp` of `path2draw/ui`, the whole drawing app in one call. Every example page is in [the list of examples](https://kmk2t.github.io/path2draw/examples/).",
  ];
  out.push(
    ["| Import | Names | For |", "| --- | --- | --- |"]
      .concat(
        entries.map(({ importName, page, model }) => {
          const count = new Set(model.members[0].members.map((item) => item.name)).size;
          const what = firstSentence(parseDoc(model.docComment).summary);
          return `| [\`${importName}\`](${page}) | ${count} | ${cell(prose(what, "README.md", links))} |`;
        }),
      )
      .join("\n"),
  );
  for (const { importName, page, model } of entries) {
    out.push(`## \`${importName}\``);
    const items = model.members[0].members;
    for (const [title, kinds] of SECTIONS) {
      const names = [
        ...new Set(items.filter((item) => kinds.includes(item.kind)).map((item) => item.name)),
      ];
      if (names.length === 0) continue;
      out.push(
        `${title}: ${names.map((name) => `[\`${name}\`](${page}#${anchorOf(name)})`).join(", ")}`,
      );
    }
  }
  out.push(
    "## Size",
    SIZE_INTRO,
    mark("size-pages", sizes["size-pages"] ?? ""),
    SIZE_TOOLS,
    mark("size-tools", sizes["size-tools"] ?? ""),
    `The app of \`path2draw/ui\` adds ${mark("size-app-added", sizes["size-app-added"] ?? "")} of gzip, CSS included, to a page with all seven tools. It picks its tools by name, so all nine are always in it.`,
  );
  return `${out.join("\n\n")}\n`;
}
