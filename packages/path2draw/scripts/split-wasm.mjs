// Divides the module of a drawing, so that a page loads only what its tools compute: what every
// drawing needs is in the first module, and each other one joins it once it is used
// (`src/wasm/module.ts`). They have one memory. A part calls the functions of the first module as
// imports, and the first module calls those of a part (`entered`) through a table, which is empty
// until the part has joined: a page without the part must not get there.

/** `entered`: functions of Rust with `#[inline(never)]` that are also called from outside the part */
export const PARTS = {
  // What moveTool and editTool do
  edit: {
    exported: [
      "drag_begin",
      "drag_cancel",
      "drag_end",
      "drag_to",
      "frames",
      "grabbed",
      "nearest",
      "points_of",
      "press_at",
      "reshape",
      "touched_by",
    ],
    entered: [],
  },
  // What path2draw/animate does
  motion: {
    exported: ["motions", "play_frame", "set_live"],
    entered: [
      "motion::Motions::new",
      "motion::frame::Motions::frame",
      "motion::frame::Motions::moving",
      "motion::frame::Seeing::new",
      "motion::frame::Seeing::shape",
      "svg::motions::animated",
    ],
  },
};

/** The words as they are in the name of a function in a module, such as "6motion" */
const wordsOf = (path) => path.split("::").map((word) => `${word.length}${word}`);

/** What wasm-opt is to keep as functions of their own */
export const keptApart = Object.values(PARTS).flatMap(({ entered }) =>
  entered.map((path) => `--no-inline=*${wordsOf(path).join("*")}`),
);

const CALLED = /\((?:call|ref\.func) \$([^\s)]+)/g;
const FUNCTION = /^ \(func \$(\S+)/;
const EXPORTED_FUNCTION = /^ \(export "(\w+)" \(func \$([^\s)]+)\)\)/;

const only = (found, what) => {
  if (found.length !== 1) throw new Error(`split-wasm: ${found.length} are ${what}, not 1`);
  return found[0];
};

/**
 * The text of each module, by its name, from the text of the whole one with the names of its
 * functions, as `wasm-opt -S` writes it
 */
export function split(text) {
  const functions = new Map();
  const exported = new Map();
  const others = [];
  // Each of them starts after one space, and what is in it after more
  for (const item of text
    .trimEnd()
    .split(/\n(?= \(|\)$)/)
    .slice(1, -1)) {
    const [, name] = FUNCTION.exec(item) ?? [];
    const [, outside, inside] = EXPORTED_FUNCTION.exec(item) ?? [];
    if (name) functions.set(name, item);
    else if (outside) exported.set(outside, inside);
    else others.push(item);
  }
  const callsOf = (name) =>
    new Set(Array.from(functions.get(name).matchAll(CALLED), ([, called]) => called));
  /** All that these call, but for the functions `apart` and what only those call */
  const reached = (names, apart) => {
    const all = new Set();
    const next = [...names];
    for (let name = next.pop(); name; name = next.pop()) {
      if (all.has(name) || apart.has(name)) continue;
      all.add(name);
      next.push(...callsOf(name));
    }
    return all;
  };

  /** The functions that are entered, by the part they are of */
  const entered = new Map();
  for (const [part, { entered: paths }] of Object.entries(PARTS)) {
    for (const path of paths) {
      const words = wordsOf(path);
      // A method or a function, and no closure in one
      const ofPath = new RegExp(`^_RNv[MN].*${words.join(".*")}$`);
      const isIt = (name) => ofPath.test(name);
      entered.set(only([...functions.keys()].filter(isIt), path), part);
    }
  }
  const places = [...entered.keys()];
  const exportedByParts = new Set(Object.values(PARTS).flatMap((part) => part.exported));
  const inTable = others
    .filter((item) => item.startsWith(" (elem "))
    .flatMap((item) => Array.from(item.matchAll(/\$([^\s)]+)/g), ([, name]) => name))
    .filter((name) => functions.has(name));
  const ofAll = [...exported].filter(([name]) => !exportedByParts.has(name));
  const first = reached([...ofAll.map(([, name]) => name), ...inTable], new Set(places));

  const ofParts = Object.entries(PARTS).map(([part, { exported: names }]) => {
    const own = places.filter((name) => entered.get(name) === part);
    const starts = names.map((name) => {
      if (!exported.has(name)) throw new Error(`split-wasm: no function ${name} is exported`);
      return exported.get(name);
    });
    const ofOthers = new Set(places.filter((name) => !own.includes(name)));
    return { part, own, names, all: reached([...starts, ...own], ofOthers) };
  });
  const isShared = (name) => ofParts.filter(({ all }) => all.has(name)).length > 1;
  for (const name of functions.keys()) {
    if (!isShared(name)) continue;
    for (const one of reached([name], new Set(places))) first.add(one);
  }

  const typesOf = (name) => {
    const [head] = functions.get(name).split("\n");
    const params = Array.from(head.matchAll(/\(param \$\S+ (\w+)\)/g), ([, type]) => type);
    const results = Array.from(head.matchAll(/\(result (\w+)\)/g), ([, type]) => type);
    const list = (word, types) => (types.length ? `(${word} ${types.join(" ")})` : "");
    return { params, both: `${list("param", params)} ${list("result", results)}` };
  };
  /** Short names of the functions that the first module gives the parts */
  const given = new Map();
  const nameOf = (name) => {
    if (!given.has(name)) given.set(name, `${given.size.toString(36)}_`);
    return given.get(name);
  };
  const declared = (kind) =>
    only(
      others.filter((item) => item.startsWith(` (${kind} `)),
      kind,
    );
  const [, memory, pages] = /\$(\S+) (\d+)/.exec(declared("memory"));
  const [, stack] = /\$(\S+) \(mut i32\)/.exec(declared("global"));
  const [, table, size] = /\$(\S+) (\d+)/.exec(declared("table"));
  const types = others.filter((item) => /^ \((?:type|rec) /.test(item));
  const slots = `(table $slots ${places.length} funcref)`;
  const moduleOf = (items) => `(module\n${items.join("\n")}\n)\n`;

  const modules = ofParts.map(({ part, own, names, all }) => {
    const inside = [...all].filter((name) => !first.has(name));
    const isInside = new Set(inside);
    const needed = new Set(inside.flatMap((name) => [...callsOf(name)]));
    const imported = [...needed].filter((name) => !isInside.has(name));
    return [
      part,
      moduleOf([
        ...types,
        ` (import "p" "memory" (memory $${memory} ${pages}))`,
        ` (import "p" "__stack_pointer" (global $${stack} (mut i32)))`,
        ` (import "p" "table" (table $${table} ${size} funcref))`,
        ` (import "p" "slots" ${slots})`,
        ...imported.map(
          (name) => ` (import "p" "${nameOf(name)}" (func $${name} ${typesOf(name).both}))`,
        ),
        ...own.map(
          (name) => ` (elem (table $slots) (i32.const ${places.indexOf(name)}) func $${name})`,
        ),
        ...names.map((name) => ` (export "${name}" (func $${exported.get(name)}))`),
        ...inside.map((name) => functions.get(name)),
      ]),
    ];
  });
  const through = places.map((name, place) => {
    const { params, both } = typesOf(name);
    const given = params.map((_, i) => `(local.get ${i})`).join(" ");
    return ` (func $${name} ${both} (call_indirect $slots ${both} ${given} (i32.const ${place})))`;
  });
  const whole = moduleOf([
    ...others,
    ` ${slots}`,
    ` (export "slots" (table $slots))`,
    ` (export "table" (table $${table}))`,
    ...[...ofAll, ...[...given].map(([name, short]) => [short, name])].map(
      ([outside, inside]) => ` (export "${outside}" (func $${inside}))`,
    ),
    ...[...first].map((name) => functions.get(name)),
    ...through,
  ]);
  return { first: whole, ...Object.fromEntries(modules) };
}
