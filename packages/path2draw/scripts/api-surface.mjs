// The public surface of path2draw: every public name, parameter, return type and member of each
// entry, one line each, made from the doc models of API Extractor (with the reference pages, by
// `bun run api`). The release labels of CI (release-labels.mjs) compare it between two commits.
//
// A line is `<key> <kind>[ readonly][ <name>][?][: <type>]`:
//   path2draw:draw function
//   path2draw:draw(2) param options?: DrawOptions
//   path2draw:draw() returns: Drawing
//   path2draw:DrawOptions.background property?: string
// The key is `<import>:<name>[.<member>][#<overload>]`, then `(<n>)` for the n-th parameter, `()`
// for the return type, `<>` for the type parameters and `[extends]`, `[implements]` for the heritage.

export const SURFACE_PAGE = "surface.md";
const BLOCK = "```text";

const oneLine = (text) => text.replace(/\s+/g, " ").trim();

const tokens = (item, range) =>
  oneLine(
    (range ? item.excerptTokens.slice(range.startIndex, range.endIndex) : item.excerptTokens)
      .map((token) => token.text)
      .join(""),
  );

const KINDS = {
  Function: "function",
  Interface: "interface",
  TypeAlias: "type",
  Class: "class",
  Variable: "variable",
  Enum: "enum",
  Namespace: "namespace",
  PropertySignature: "property",
  Property: "property",
  MethodSignature: "method",
  Method: "method",
  Constructor: "constructor",
  ConstructSignature: "construct-signature",
  CallSignature: "call-signature",
  IndexSignature: "index-signature",
  EnumMember: "enum-member",
};

function line(key, kind, { readonly = false, name, optional = false, type } = {}) {
  let text = `${key} ${kind}`;
  if (readonly) text += " readonly";
  if (name !== undefined) text += ` ${name}`;
  if (optional) text += "?";
  if (type !== undefined) text += `: ${type}`;
  return text;
}

function itemLines(item, key, out) {
  const kind = KINDS[item.kind] ?? item.kind.toLowerCase();
  const flags = { readonly: item.isReadonly === true, optional: item.isOptional === true };
  if (item.propertyTypeTokenRange) {
    out.push(line(key, kind, { ...flags, type: tokens(item, item.propertyTypeTokenRange) }));
  } else if (item.variableTypeTokenRange) {
    out.push(line(key, kind, { ...flags, type: tokens(item, item.variableTypeTokenRange) }));
  } else if (item.typeTokenRange) {
    out.push(line(key, kind, { type: tokens(item, item.typeTokenRange) }));
  } else if (item.initializerTokenRange && item.kind === "EnumMember") {
    out.push(line(key, kind, { type: tokens(item, item.initializerTokenRange) }));
  } else if (item.parameters || item.members || item.kind === "Namespace") {
    out.push(line(key, kind, flags));
  } else {
    out.push(line(key, kind, { type: tokens(item) }));
  }
  if (item.typeParameters?.length > 0) {
    const params = item.typeParameters.map((p) => {
      const constraint = tokens(item, p.constraintTokenRange);
      const fallback = tokens(item, p.defaultTypeTokenRange);
      return `${p.typeParameterName}${constraint ? ` extends ${constraint}` : ""}${fallback ? ` = ${fallback}` : ""}`;
    });
    out.push(line(`${key}<>`, "type-params", { type: params.join(", ") }));
  }
  item.parameters?.forEach((p, i) => {
    out.push(
      line(`${key}(${i + 1})`, "param", {
        name: p.parameterName,
        optional: p.isOptional === true,
        type: tokens(item, p.parameterTypeTokenRange),
      }),
    );
  });
  if (item.returnTypeTokenRange) {
    out.push(line(`${key}()`, "returns", { type: tokens(item, item.returnTypeTokenRange) }));
  }
  const heritage = [
    ["extends", item.extendsTokenRange ? [item.extendsTokenRange] : item.extendsTokenRanges],
    ["implements", item.implementsTokenRanges],
  ];
  for (const [word, ranges] of heritage) {
    const types = (ranges ?? []).map((range) => tokens(item, range)).filter(Boolean);
    if (types.length > 0) out.push(line(`${key}[${word}]`, word, { type: types.join(", ") }));
  }
  membersLines(item.members ?? [], key, ".", out);
}

function membersLines(members, owner, joiner, out) {
  const counts = new Map();
  for (const member of members) {
    const name = member.name ?? KINDS[member.kind] ?? member.kind;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const seen = new Map();
  for (const member of members) {
    const name = member.name ?? KINDS[member.kind] ?? member.kind;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    const overload = counts.get(name) > 1 && n > 1 ? `#${n}` : "";
    itemLines(member, `${owner}${joiner}${name}${overload}`, out);
  }
}

/**
 * The lines of the surface of the entries, sorted.
 * @param {{ importName: string, model: { members: { members: object[] }[] } }[]} entries
 */
export function surfaceLines(entries) {
  const out = [];
  for (const { importName, model } of entries) {
    membersLines(model.members[0].members, importName, ":", out);
  }
  return out.sort();
}

/** The page docs/reference/surface.md. */
export function renderSurface(entries) {
  return [
    "# The public surface of path2draw",
    "",
    "<!-- Made by `bun run api` from the public interface (src/publicInterface.ts). Do not edit: change it and run it again. -->",
    "",
    "Every public name of each import, with its parameters, return type and members, one line each, in the form `<import>:<name>[.<member>] <kind>[ readonly][ <name>][?][: <type>]`. The check of the release labels in CI compares this page between the base and the head of a pull request (CONTRIBUTING.md, Release labels). To read the API, see [the reference](README.md).",
    "",
    BLOCK,
    ...surfaceLines(entries),
    "```",
    "",
  ].join("\n");
}

const LINE =
  /^(?<key>\S+) (?<kind>[a-z-]+)(?<readonly> readonly)?(?: (?<name>[^\s?:]+))?(?<optional>\?)?(?:: (?<type>.*))?$/;

/**
 * The records of a surface page, by key.
 * @param {string} page the text of docs/reference/surface.md
 * @returns {Map<string, { key: string, kind: string, readonly: boolean, name?: string,
 *   optional: boolean, type?: string }>}
 */
export function parseSurface(page) {
  const start = page.indexOf(`${BLOCK}\n`);
  if (start === -1) throw new Error(`the surface has no ${BLOCK} block`);
  const body = page.slice(start + BLOCK.length + 1).split("\n```")[0];
  const records = new Map();
  for (const text of body.split("\n").filter(Boolean)) {
    const m = LINE.exec(text);
    if (!m?.groups) throw new Error(`the surface has a line it cannot read: ${text}`);
    const { key, kind, readonly, name, optional, type } = m.groups;
    records.set(key, {
      key,
      kind,
      readonly: readonly !== undefined,
      name,
      optional: optional !== undefined,
      type,
    });
  }
  return records;
}
