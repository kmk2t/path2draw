import fc from "fast-check";
import { describe, expect, it } from "vitest";
import saved0012 from "../../testing/fixtures/drawing-0.0.12.json" with { type: "json" };
import saved0022 from "../../testing/fixtures/drawing-0.0.22.json" with { type: "json" };
import sample from "../../testing/fixtures/drawing-schema-1.json" with { type: "json" };
import { sampleScene } from "../../testing/scene.ts";
import { sceneAsSaved, sceneFromData, strokeAsPath } from "../../testing/scenes.ts";
import { validationError } from "../../testing/validation-error.ts";
import { sameValues, sceneToData } from "./data.ts";

type Scene = ReturnType<typeof sceneAsSaved>;
type Shape = Scene["shapes"][string];
type Style = Shape["style"];

const issuePaths = (data: unknown): string[] => {
  try {
    sceneAsSaved(data);
  } catch (error) {
    expect(error).toEqual(validationError());
    return (error as { issues: { path: string }[] }).issues.map((i) => i.path);
  }
  throw new Error("sceneAsSaved did not throw");
};

describe("sceneToData", () => {
  it("is equal to the scene and shares nothing with it", () => {
    const scene: Scene = sampleScene();
    const data = sceneToData(scene);
    expect(data).toEqual(scene);
    expect(data).not.toBe(scene);
    expect(data.shapes.a).not.toBe(scene.shapes.a);
    expect(data.shapes.a?.style.lineDash).not.toBe(scene.shapes.a?.style.lineDash);
    expect(data.shapes.a?.transform).not.toBe(scene.shapes.a?.transform);
    const [stroke, original] = [data.shapes.b, scene.shapes.b];
    if (stroke?.type !== "stroke" || original?.type !== "stroke") throw new Error("fixture");
    expect(stroke.points).not.toBe(original.points);
    expect(stroke.pressures).not.toBe(original.pressures);
  });
});

/** The text of a drawing, with its own fields in the order that they are written in */
const textOf = ({ shapes, schema, ...sheet }: object & { shapes: object; schema: number }) => {
  const { width, height, background } = sheet as Partial<Scene>;
  return JSON.stringify({ schema, width, height, background, shapes });
};

describe("a saved drawing", () => {
  it("reads what sceneToData wrote, through JSON text", () => {
    const scene: Scene = sampleScene();
    const read = sceneAsSaved(JSON.parse(JSON.stringify(sceneToData(scene))));
    expect(read).toStrictEqual(scene);
  });

  it("reads hidden and locked shapes back", () => {
    const scene: Scene = sampleScene();
    scene.shapes.a = { ...(scene.shapes.a as Shape), hidden: true };
    scene.shapes.b = { ...(scene.shapes.b as Shape), locked: true };
    const text = JSON.stringify(sceneToData(scene));
    const read = sceneAsSaved(JSON.parse(text));
    expect(read).toEqual(scene);
    expect(JSON.stringify(sceneToData(read))).toBe(text);
  });

  it("copies the value, so changing it afterwards does not change the scene", () => {
    const data = sceneToData(sampleScene());
    const read = sceneAsSaved(data);
    expect(read).not.toBe(data);
    (data as { width: number }).width = 1;
    (data.shapes.a as Shape).style.fillStyle = "#0f0";
    expect(read).toEqual(sampleScene());
  });

  it("a value that is not an object is one issue at the root", () => {
    for (const bad of [null, undefined, 1, "x", true, [], [sampleScene()], new Date(0)]) {
      expect(issuePaths(bad), String(bad)).toEqual([""]);
    }
  });

  it("a value that cannot be copied (it holds a function) is one issue at the root", () => {
    expect(issuePaths({ ...sampleScene(), shapes: { a: () => {} } })).toEqual([""]);
  });

  it("the message never names an internal type", () => {
    expect(() => sceneAsSaved(null)).toThrow(/^\(root\): the data must be an object/);
  });

  it("a wrong schema, a wrong size and a broken shape are reported with their place", () => {
    expect(issuePaths({ ...sampleScene(), schema: 0 })).toEqual(["schema"]);
    expect(issuePaths({ ...sampleScene(), schema: "1" })).toEqual(["schema"]);
    const { schema: _schema, ...withoutSchema } = sampleScene();
    expect(issuePaths(withoutSchema)).toEqual(["schema"]);
    expect(issuePaths({ ...sampleScene(), width: 0 })).toEqual(["width"]);
    const broken = JSON.parse(JSON.stringify(sampleScene()));
    broken.shapes.b.points = [0, 0, 1, "1", 2, 1];
    broken.shapes.a.style.lineCap = "pointy";
    broken.extra = true;
    expect(issuePaths(broken).sort()).toEqual([
      "extra",
      "shapes.a.style.lineCap",
      "shapes.b.points",
    ]);
  });

  it("data of a newer format says so, and reports nothing else", () => {
    const newer = { schema: 3, somethingNew: [] };
    expect(issuePaths(newer)).toEqual(["schema"]);
    expect(() => sceneAsSaved(newer)).toThrow(/schema 3 is newer than this version of path2draw/);
    expect(() => sceneAsSaved(newer)).toThrow(
      expect.objectContaining({
        issues: [expect.objectContaining({ code: "unsupported_schema" })],
      }),
    );
  });

  it("a sparse array is rejected: its holes would not survive JSON", () => {
    const scene: Scene = sampleScene();
    const sparse: number[] = [];
    sparse[1] = 2;
    sparse.length = 4;
    (scene.shapes.a as Shape).style.lineDash = sparse;
    expect(issuePaths(scene)).toEqual(["shapes.a.style.lineDash"]);
  });
});

describe("a drawing saved with schema 1 stays readable (drawing-schema-1.json is a saved file: never edit it to make this pass)", () => {
  it("is read, with nothing dropped or changed", () => {
    const scene = sceneAsSaved(sample);
    expect(scene).toEqual({ ...sample, schema: 2 });
    expect([scene.width, scene.height, scene.background]).toEqual([800, 600, "#fff"]);
  });

  it("holds every kind of shape and every style property", () => {
    const shapes = Object.values(sceneAsSaved(sample).shapes);
    expect(shapes.length).toBe(6);
    expect(shapes.some((s) => s.type === "path")).toBe(true);
    expect(shapes.some((s) => s.type === "stroke" && s.pressures !== undefined)).toBe(true);
    expect(shapes.some((s) => s.type === "stroke" && s.pressures === undefined)).toBe(true);
    expect(shapes.some((s) => s.transform !== undefined)).toBe(true);
    const styleKeys = new Set(shapes.flatMap((s) => Object.keys(s.style)));
    expect([...styleKeys].sort()).toEqual([
      "fillRule",
      "fillStyle",
      "globalAlpha",
      "lineCap",
      "lineDash",
      "lineDashOffset",
      "lineJoin",
      "lineWidth",
      "miterLimit",
      "strokeStyle",
    ]);
  });

  it("is written back as the same JSON, in schema 2", () => {
    const scene = sceneAsSaved(sample);
    expect(JSON.parse(JSON.stringify(sceneToData(scene)))).toEqual({ ...sample, schema: 2 });
  });
});

describe("schema 2", () => {
  it("is what sceneToData writes, also for a drawing read from schema 1", () => {
    expect(sceneToData(sampleScene()).schema).toBe(2);
    expect(sceneToData(sceneAsSaved(sample)).schema).toBe(2);
  });

  it("is read, and written back as the same JSON", () => {
    const data = JSON.parse(JSON.stringify({ ...sample, schema: 2 }));
    const scene = sceneAsSaved(data);
    expect(scene).toEqual(data);
    const text = JSON.stringify(sceneToData(scene));
    expect(JSON.parse(text)).toEqual(data);
    expect(JSON.stringify(sceneToData(sceneAsSaved(JSON.parse(text))))).toBe(text);
  });

  it("still rejects a property it does not know, at the top and in a shape", () => {
    const data = { ...sampleScene(), schema: 2, extra: true };
    data.shapes.a = { ...data.shapes.a, label: "hello" } as never;
    expect(issuePaths(data).sort()).toEqual(["extra", "shapes.a.label"]);
  });
});

describe("a drawing saved by 0.0.12, before groups (drawing-0.0.12.json is a saved file: never edit it to make this pass)", () => {
  it("is read, with nothing dropped or changed, and written back as the same JSON", () => {
    const scene = sceneAsSaved(saved0012);
    expect(scene).toEqual(saved0012);
    expect(JSON.stringify(sceneToData(scene))).toBe(JSON.stringify(saved0012));
  });
});

describe("a drawing saved by 0.0.22, before the motions of groups (drawing-0.0.22.json is a saved file: never edit it to make this pass)", () => {
  it("is read, with nothing dropped or changed, and written back as the same JSON", () => {
    const scene = sceneAsSaved(saved0022);
    expect(scene).toEqual(saved0022);
    expect(JSON.stringify(sceneToData(scene))).toBe(textOf(saved0022));
  });
});

describe("the motions of the groups of a shape", () => {
  const spin = { type: "rotate", turns: 1, duration: 2 };
  const withGroupMotions = (groupMotions: unknown, id = "a", schema = 2) => {
    const data = JSON.parse(JSON.stringify(saved0022));
    data.schema = schema;
    data.shapes[id].groupMotions = groupMotions;
    return data;
  };

  it.each([
    ["one", { out: spin }],
    ["one of each group", { in: { type: "blink", duration: 1, repeat: "loop" }, out: spin }],
  ])("are saved and read again unchanged, through JSON text: %s", (_, groupMotions) => {
    const data = withGroupMotions(groupMotions);
    const saved = JSON.stringify(sceneToData(sceneAsSaved(data)));
    expect(saved).toBe(textOf(data));
    expect(JSON.parse(saved).schema).toBe(2);
  });

  it.each<[string, unknown, string[]]>([
    ["that are not an object", [spin], [""]],
    ["of null", null, [""]],
    ["that are empty", {}, [""]],
    ["of a group the shape is not in", { out: spin, other: spin }, [".other"]],
    ["of a name every object has", { toString: spin }, [".toString"]],
    ["that are broken", { out: { type: "rotate", duration: 0 } }, [".out.duration", ".out.turns"]],
    ["of null for a group", { out: null }, [".out"]],
  ])("%s are a ValidationError, with its place", (_, groupMotions, places) => {
    expect(issuePaths(withGroupMotions(groupMotions)).sort()).toEqual(
      places.map((place) => `shapes.a.groupMotions${place}`),
    );
  });

  it("are not for a shape in no group", () => {
    expect(issuePaths(withGroupMotions({ out: spin }, "d"))).toEqual(["shapes.d.groupMotions.out"]);
  });

  it("are not in schema 1", () => {
    expect(issuePaths(withGroupMotions({ out: spin }, "a", 1))).toContain("shapes.a.groupMotions");
  });
});

describe("the groups of a shape", () => {
  const withGroups = (groups: unknown, id = "line") => {
    const data = JSON.parse(JSON.stringify(saved0012));
    data.shapes[id].groups = groups;
    return data;
  };
  const ids = (count: number) => Array.from({ length: count }, (_, i) => `g${i}`);

  it.each([
    ["one", ["body"]],
    ["one inside another", ["body", "eye_L-1"]],
    ["32", ids(32)],
    ["an id of 64 characters", ["a".repeat(64)]],
  ])("are saved and read again unchanged, through JSON text: %s", (_, groups) => {
    const data = withGroups(groups);
    const saved = JSON.stringify(sceneToData(sceneAsSaved(data)));
    expect(saved).toBe(textOf(data));
    expect(JSON.parse(saved).schema).toBe(2);
    expect(sceneAsSaved(JSON.parse(saved)).shapes.line).toEqual(data.shapes.line);
  });

  it.each([
    ["not an array", "body"],
    ["null", null],
    ["an empty array", []],
    ["33 ids", ids(33)],
    ["an id twice", ["a", "b", "a"]],
    ["an id that is not a string", [1]],
    ["an empty id", [""]],
    ["an id with a slash", ["a/b"]],
    ["an id of 65 characters", ["a".repeat(65)]],
  ])("are refused: %s", (_, groups) => {
    expect(new Set(issuePaths(withGroups(groups)))).toEqual(new Set(["shapes.line.groups"]));
  });

  it("are refused in schema 1, and on a pen line kept as points", () => {
    const old = JSON.parse(JSON.stringify(sampleScene()));
    old.shapes.a.groups = ["body"];
    expect(issuePaths({ ...old, schema: 1 })).toEqual(["shapes.a.groups"]);
    const stroke = JSON.parse(JSON.stringify(sampleScene()));
    stroke.shapes.b.groups = ["body"];
    expect(issuePaths({ ...stroke, schema: 2 })).toEqual(["shapes.b.groups"]);
  });
});

describe("a text shape", () => {
  const text = { value: "Hello\n<world> & 'you'\n\n日本語", size: 24, family: "serif" };
  const withText = (more: object = {}) => {
    const data = JSON.parse(JSON.stringify(sampleScene()));
    data.shapes.t = {
      type: "path",
      id: "t",
      z: "a",
      d: "M0 0H120V86H0Z",
      transform: [2, 0, 0, 2, 10, 20],
      style: { fillStyle: "#123456", globalAlpha: 0.5 },
      text,
      ...more,
    };
    return data;
  };

  it("is read from schema 2 data, saved and read again unchanged, through JSON text", () => {
    const data = withText();
    const scene = sceneAsSaved(data);
    expect(scene.shapes.t).toEqual(data.shapes.t);
    const saved = JSON.stringify(sceneToData(scene));
    expect(JSON.parse(saved)).toEqual(data);
    expect(JSON.stringify(sceneToData(sceneAsSaved(JSON.parse(saved))))).toBe(saved);
  });

  it.each(["sans-serif", "serif", "monospace"])("takes the family %s", (family) => {
    expect(() => sceneAsSaved(withText({ text: { ...text, family } }))).not.toThrow();
  });

  it("is not in schema 1: there text is an unknown property", () => {
    expect(issuePaths({ ...withText(), schema: 1 })).toEqual(["shapes.t.text"]);
  });

  it("is not on a pen line kept as points", () => {
    const data = withText();
    data.shapes.b.text = text;
    expect(issuePaths(data)).toEqual(["shapes.b.text"]);
  });

  it.each([
    ["a text that is not an object", "Hello", ["shapes.t.text"]],
    ["a text of null", null, ["shapes.t.text"]],
    ["a text without its value", { size: 24, family: "serif" }, ["shapes.t.text.value"]],
    ["a text with a value that is not a string", { ...text, value: 1 }, ["shapes.t.text.value"]],
    ["a text without its size", { value: "a", family: "serif" }, ["shapes.t.text.size"]],
    ["a text with a size of 0", { ...text, size: 0 }, ["shapes.t.text.size"]],
    ["a text with a negative size", { ...text, size: -1 }, ["shapes.t.text.size"]],
    [
      "a text with a size that is not finite",
      { ...text, size: Number.POSITIVE_INFINITY },
      ["shapes.t.text.size"],
    ],
    ["a text with a size that is a string", { ...text, size: "24" }, ["shapes.t.text.size"]],
    ["a text without its family", { value: "a", size: 24 }, ["shapes.t.text.family"]],
    [
      "a text with a family it does not know",
      { ...text, family: "cursive" },
      ["shapes.t.text.family"],
    ],
    ["a text with a property it does not know", { ...text, bold: true }, ["shapes.t.text.bold"]],
  ])("%s is a ValidationError, with its place", (_, bad, paths) => {
    expect(issuePaths(withText({ text: bad })).sort()).toEqual(paths);
  });
});

describe("an infinite canvas", () => {
  const infiniteData = () => {
    const { width: _w, height: _h, ...rest } = sampleScene();
    return { ...rest, infinite: true as const };
  };

  it("is read with no size: width and height are Infinity", () => {
    const scene = sceneAsSaved(infiniteData());
    expect(scene.width).toBe(Number.POSITIVE_INFINITY);
    expect(scene.height).toBe(Number.POSITIVE_INFINITY);
    expect(scene.shapes).toEqual(sampleScene().shapes);
    expect(scene.background).toBe("#ffffff");
  });

  it("is saved as infinite: true with no width and height, and read again unchanged, through JSON text", () => {
    const data = infiniteData();
    const text = JSON.stringify(sceneToData(sceneAsSaved(data)));
    expect(JSON.parse(text)).toEqual({ ...data, schema: 2 });
    expect(JSON.parse(text)).not.toHaveProperty("width");
    expect(JSON.stringify(sceneToData(sceneAsSaved(JSON.parse(text))))).toBe(text);
  });

  it("infinite with a size, or with one side of it, is a ValidationError", () => {
    expect(issuePaths({ ...infiniteData(), width: 10, height: 10 }).sort()).toEqual([
      "height",
      "width",
    ]);
    expect(issuePaths({ ...infiniteData(), width: 10 })).toEqual(["width"]);
    expect(issuePaths({ ...infiniteData(), height: 10 })).toEqual(["height"]);
  });

  it("a size with one side missing is a ValidationError", () => {
    const { height: _h, ...onlyWidth } = sampleScene();
    expect(issuePaths(onlyWidth)).toEqual(["height"]);
    const { width: _w, ...onlyHeight } = sampleScene();
    expect(issuePaths(onlyHeight)).toEqual(["width"]);
  });

  it("infinite is true or left out, and only in schema 2", () => {
    expect(issuePaths({ ...sampleScene(), infinite: false })).toEqual(["infinite"]);
    expect(issuePaths({ ...infiniteData(), schema: 1 })).toContain("infinite");
  });

  it("a width or height of Infinity is not data with a size", () => {
    expect(issuePaths({ ...sampleScene(), width: Infinity, height: Infinity }).sort()).toEqual([
      "height",
      "width",
    ]);
  });
});

describe("any valid drawing survives the round trip", () => {
  const num = fc.double({ min: -1e6, max: 1e6, noNaN: true });
  const positive = fc.double({ min: 1e-3, max: 1e6, noNaN: true });
  const unit = fc.double({ min: 0, max: 1, noNaN: true });
  const distance = fc.double({ min: 0, max: 1e6, noNaN: true });
  const text = fc.string({ unit: "binary", maxLength: 20 });
  const style: fc.Arbitrary<Style> = fc.record(
    {
      fillStyle: text,
      fillRule: fc.constantFrom("nonzero" as const, "evenodd" as const),
      strokeStyle: text,
      lineWidth: fc.double({ min: 1e-3, max: 1e3, noNaN: true }),
      lineCap: fc.constantFrom("butt" as const, "round" as const, "square" as const),
      lineJoin: fc.constantFrom("bevel" as const, "round" as const, "miter" as const),
      miterLimit: positive,
      lineDash: fc.array(fc.double({ min: 0, max: 100, noNaN: true }), { maxLength: 4 }),
      lineDashOffset: num,
      globalAlpha: unit,
      shadowColor: text,
      shadowBlur: distance,
      shadowOffsetX: num,
      shadowOffsetY: num,
      blur: distance,
    },
    { requiredKeys: [] },
  );
  const base = {
    z: fc.stringMatching(/^[0-9A-Za-z]{0,3}[1-9A-Za-z]$/),
    style,
    transform: fc.tuple(num, num, num, num, num, num),
    hidden: fc.constant(true as const),
    locked: fc.constant(true as const),
  };
  const pathShape = fc.record(
    {
      ...base,
      type: fc.constant("path" as const),
      d: text,
      text: fc.record({
        value: fc.string({ unit: "binary", maxLength: 40 }),
        size: positive,
        family: fc.constantFrom("sans-serif" as const, "serif" as const, "monospace" as const),
      }),
    },
    { requiredKeys: ["z", "style", "type", "d"] },
  );
  const strokeShape = fc
    .tuple(
      fc.record(
        { ...base, type: fc.constant("stroke" as const) },
        { requiredKeys: ["z", "style", "type"] },
      ),
      fc.array(fc.tuple(num, num, unit), { maxLength: 6 }),
      fc.boolean(),
    )
    .map(([shape, points, withPressures]) => ({
      ...shape,
      points: points.flatMap((point) => [point[0], point[1]]),
      ...(withPressures ? { pressures: points.map(([, , p]) => p) } : {}),
    }));
  const scene: fc.Arbitrary<Scene> = fc
    .record(
      {
        width: positive,
        height: positive,
        background: text,
        shapes: fc.dictionary(
          fc.stringMatching(/^[A-Za-z0-9_-]{1,8}$/).filter((id) => validId(id)),
          fc.oneof(pathShape, strokeShape),
          { maxKeys: 6 },
        ),
      },
      { requiredKeys: ["width", "height", "shapes"] },
    )
    .map(({ shapes, ...rest }) => ({
      schema: 2 as const,
      ...rest,
      shapes: Object.fromEntries(
        Object.entries(shapes).map(([id, shape]) => [id, { ...shape, id } as Shape]),
      ),
    }));

  function validId(id: string): boolean {
    return !["__proto__", "constructor", "prototype"].includes(id);
  }

  it("write → JSON text → read gives the same drawing (-0 is 0 in JSON) and the same JSON text", () => {
    fc.assert(
      fc.property(scene, (original) => {
        expect(() => sceneAsSaved(original)).not.toThrow();
        const text1 = JSON.stringify(sceneToData(original));
        const read = sceneAsSaved(JSON.parse(text1));
        expect(read).toStrictEqual(JSON.parse(JSON.stringify(original)));
        expect(JSON.stringify(sceneToData(read))).toBe(text1);
        expect(Object.keys(read.shapes).length).toBe(Object.keys(original.shapes).length);
      }),
    );
  });
});

describe("a pen line kept as points", () => {
  it("turns each pen line kept as points into a path, and keeps everything else", () => {
    const scene: Scene = sampleScene();
    scene.shapes.b = { ...(scene.shapes.b as Shape), hidden: true, locked: true };
    const read = sceneFromData(scene);
    const { a, b } = read.shapes;
    expect(a).toEqual(scene.shapes.a);
    if (b?.type !== "path") throw new Error("the stroke is not a path");
    expect(b.d).toMatch(/^M/);
    expect(b).toEqual({
      type: "path",
      id: "b",
      z: "V",
      d: b.d,
      hidden: true,
      locked: true,
      style: scene.shapes.b?.style,
    });
  });

  it("is a path in what is read of the saved file, which keeps the others as they are", () => {
    const { shapes } = sceneFromData(sample);
    for (const saved of Object.values(sample.shapes)) {
      const shape = shapes[saved.id as string];
      const { id, z, style } = saved;
      if (saved.type === "path") expect(shape).toEqual(saved);
      else expect(shape).toMatchObject({ type: "path", id, z, style });
    }
  });

  it("turns a stroke of one point into a dot that is still drawn", () => {
    const one = strokeAsPath({ type: "stroke", id: "p", z: "a", points: [3, 4], style: {} });
    expect(one.d).toMatch(/^M3 4/);
  });
});

describe("an image shape", () => {
  const PNG =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  const image = { src: PNG, width: 120, height: 86 };
  const withImage = (more: object = {}) => {
    const data = JSON.parse(JSON.stringify(sampleScene()));
    data.shapes.i = {
      type: "path",
      id: "i",
      z: "a",
      d: "M0 0H120V86H0Z",
      transform: [2, 0, 0, 2, 10, 20],
      style: { globalAlpha: 0.5 },
      image,
      ...more,
    };
    return data;
  };

  it("is read from schema 2 data, saved and read again unchanged, through JSON text", () => {
    const data = withImage();
    const scene = sceneAsSaved(data);
    expect(scene.shapes.i).toEqual(data.shapes.i);
    const saved = JSON.stringify(sceneToData(scene));
    expect(JSON.parse(saved)).toEqual(data);
    expect(JSON.stringify(sceneToData(sceneAsSaved(JSON.parse(saved))))).toBe(saved);
  });

  it.each(["png", "jpeg", "webp", "gif"])("takes a data: URL of a %s", (kind) => {
    const src = `data:image/${kind};base64,AAAA`;
    expect(() => sceneAsSaved(withImage({ image: { ...image, src } }))).not.toThrow();
  });

  it("keeps its adjusted colors, saved and read again", () => {
    const colors = { grayscale: 0.5, sepia: 1, brightness: 0, contrast: 3 };
    const data = withImage({ image: { ...image, ...colors } });
    expect(JSON.parse(JSON.stringify(sceneToData(sceneAsSaved(data))))).toEqual(data);
  });

  it.each([
    ["grayscale", 1.1],
    ["grayscale", -0.1],
    ["sepia", 2],
    ["sepia", "1"],
    ["brightness", -1],
    ["brightness", null],
    ["contrast", -0.5],
    ["contrast", Number.POSITIVE_INFINITY],
  ])("refuses a %s of %j", (key, value) => {
    expect(issuePaths(withImage({ image: { ...image, [key]: value } }))).toEqual([
      `shapes.i.image.${key}`,
    ]);
  });

  it.each([
    ["shadowColor", 1],
    ["shadowBlur", -1],
    ["shadowOffsetX", "1"],
    ["shadowOffsetY", Number.NaN],
    ["blur", -1],
    ["blur", Number.POSITIVE_INFINITY],
  ])("refuses a style with a %s of %j", (key, value) => {
    expect(issuePaths(withImage({ style: { [key]: value } }))).toEqual([`shapes.i.style.${key}`]);
  });

  it("is not in schema 1: there image is an unknown property", () => {
    expect(issuePaths({ ...withImage(), schema: 1 })).toEqual(["shapes.i.image"]);
  });

  it("is not on a pen line kept as points", () => {
    const data = withImage();
    data.shapes.b.image = image;
    expect(issuePaths(data)).toEqual(["shapes.b.image"]);
  });

  it("is not also a text", () => {
    const text = { value: "a", size: 12, family: "serif" };
    expect(issuePaths(withImage({ text })).sort()).toEqual(["shapes.i.image"]);
  });

  it.each([
    ["an image that is not an object", "x", ["shapes.i.image"]],
    ["an image of null", null, ["shapes.i.image"]],
    ["an image without its src", { width: 1, height: 1 }, ["shapes.i.image.src"]],
    ["an image with a src that is not a string", { ...image, src: 1 }, ["shapes.i.image.src"]],
    ["a src that is empty", { ...image, src: "" }, ["shapes.i.image.src"]],
    ["a src that is a URL", { ...image, src: "https://example.com/a.png" }, ["shapes.i.image.src"]],
    [
      "a src that is a data: URL of text",
      { ...image, src: "data:text/html;base64,AAAA" },
      ["shapes.i.image.src"],
    ],
    [
      "a src that is a data: URL of an SVG",
      { ...image, src: "data:image/svg+xml;base64,AAAA" },
      ["shapes.i.image.src"],
    ],
    [
      "a src that is not base64",
      { ...image, src: "data:image/png,<svg onload=alert(1)>" },
      ["shapes.i.image.src"],
    ],
    [
      "a src with something after the data",
      { ...image, src: `${PNG}" onload="x` },
      ["shapes.i.image.src"],
    ],
    ["an image without its width", { src: PNG, height: 1 }, ["shapes.i.image.width"]],
    ["an image with a width of 0", { ...image, width: 0 }, ["shapes.i.image.width"]],
    ["an image with a negative height", { ...image, height: -1 }, ["shapes.i.image.height"]],
    [
      "an image with a width that is not finite",
      { ...image, width: Number.POSITIVE_INFINITY },
      ["shapes.i.image.width"],
    ],
    [
      "an image with a height that is a string",
      { ...image, height: "9" },
      ["shapes.i.image.height"],
    ],
    ["an image with a property it does not know", { ...image, alt: "x" }, ["shapes.i.image.alt"]],
  ])("%s is a ValidationError, with its place", (_, bad, paths) => {
    expect(issuePaths(withImage({ image: bad })).sort()).toEqual(paths);
  });
});

describe("the filters of a shape", () => {
  const withFilter = (filter: unknown, schema = 2) => {
    const data = JSON.parse(JSON.stringify(sceneToData(sampleScene())));
    data.schema = schema;
    data.shapes = { m: { type: "path", id: "m", z: "V", d: "M0 0H9V9Z", style: {}, filter } };
    return data;
  };
  const mosaic = { type: "mosaic", duration: 1 };

  it.each([
    [[{ type: "glitch", duration: 2, repeat: "loop" }]],
    [[{ type: "glitch", amount: 0, duration: 1, easing: "linear" }]],
    [
      [
        { ...mosaic, to: "in-out", stay: 0, delay: 0 },
        { type: "glitch", duration: 1, to: "in" },
      ],
    ],
  ])("are read and written as they are: %j", (filter) => {
    const data = withFilter(filter);
    expect(JSON.parse(JSON.stringify(sceneToData(sceneAsSaved(data))))).toEqual(data);
  });

  it.each([
    ["that are no array", { type: "glitch" }, [""]],
    ["of null", null, [""]],
    ["of none", [], [""]],
    ["with one that is no object", ["glitch"], ["[0]"]],
    ["of a type it does not know", [mosaic, { ...mosaic, type: "constructor" }], ["[1].type"]],
    ["with the same type twice", [mosaic, { ...mosaic, amount: 9 }], ["[1].type"]],
    ["without a duration", [{ type: "mosaic" }], ["[0].duration"]],
    ["with a duration of 0", [{ ...mosaic, duration: 0 }], ["[0].duration"]],
    ["with a negative amount", [{ ...mosaic, amount: -1 }], ["[0].amount"]],
    ["with a negative delay", [{ ...mosaic, delay: -1 }], ["[0].delay"]],
    ["that stay less than 0", [{ ...mosaic, stay: -1 }], ["[0].stay"]],
    ["that go nowhere", [{ ...mosaic, to: "up" }], ["[0].to"]],
    ["with an unknown repeat", [{ ...mosaic, repeat: 3 }], ["[0].repeat"]],
    ["with an unknown easing", [{ ...mosaic, easing: "bounce" }], ["[0].easing"]],
    ["with another field", [{ ...mosaic, size: 9 }], ["[0].size"]],
  ])("%s are a ValidationError, with its place", (_, filter, places) => {
    expect(issuePaths(withFilter(filter))).toEqual(
      places.map((place) => `shapes.m.filter${place}`),
    );
  });

  it("of a group are checked in the same way, and only of a group of the shape", () => {
    const of = (groupFilters: unknown) => {
      const data = withFilter([mosaic]);
      Object.assign(data.shapes.m, { groups: ["g"], groupFilters });
      return data;
    };
    const data = of({ g: [mosaic] });
    expect(JSON.parse(JSON.stringify(sceneToData(sceneAsSaved(data))))).toEqual(data);
    const at = "shapes.m.groupFilters";
    expect(issuePaths(of({ g: [{ type: "mosaic" }] }))).toEqual([`${at}.g[0].duration`]);
    expect(issuePaths(of({ h: [mosaic] }))).toEqual([`${at}.h`]);
    expect(issuePaths(of({}))).toEqual([at]);
    expect(issuePaths(of([]))).toEqual([at]);
  });

  it("are not in schema 1: there filter is an unknown property", () => {
    expect(issuePaths(withFilter([mosaic], 1))).toEqual(["shapes.m.filter"]);
  });
});

describe("a motion", () => {
  const withMotion = (motion: unknown, schema = 2) => {
    const data = JSON.parse(JSON.stringify(sceneToData(sampleScene())));
    data.schema = schema;
    data.shapes = { m: { type: "path", id: "m", z: "V", d: "M0 0H9V9Z", style: {}, motion } };
    return data;
  };

  it.each([
    { type: "move", x: -30, y: 0, duration: 2 },
    { type: "rotate", turns: -1.5, duration: 0.1, delay: 0 },
    { type: "scale", scale: 0, duration: 1, repeat: "once" },
    { type: "fade", to: "in", duration: 1, delay: 2.5, repeat: "loop" },
    { type: "fade", to: "out", duration: 1 },
    { type: "blink", duration: 1, repeat: "alternate" },
    { type: "draw", duration: 2, delay: 0.5 },
    { type: "draw", order: "together", duration: 2 },
    { type: "draw", to: "out", duration: 2 },
    { type: "draw", to: "in-out", stay: 0, duration: 2 },
    { type: "fade", to: "in-out", duration: 2 },
    { type: "move", x: 1, y: 2, duration: 2, easing: "ease-out" },
    { type: "morph", d: "M0 0L9 9", duration: 2, repeat: "alternate" },
    { type: "morph", d: "M0 0L9 9", to: "in-out", stay: 0, duration: 2 },
  ])("is read and written as it is: %j", (motion) => {
    const data = withMotion(motion);
    expect(JSON.parse(JSON.stringify(sceneToData(sceneAsSaved(data))))).toEqual(data);
  });

  it.each([
    ["that is not an object", "spin", [""]],
    ["of null", null, [""]],
    ["without a type", { duration: 1 }, [".type"]],
    ["of a type it does not know", { type: "constructor", duration: 1 }, [".type"]],
    ["without a duration", { type: "blink" }, [".duration"]],
    ["with a duration of 0", { type: "blink", duration: 0 }, [".duration"]],
    ["with a negative delay", { type: "blink", duration: 1, delay: -1 }, [".delay"]],
    ["with a repeat it does not know", { type: "blink", duration: 1, repeat: 3 }, [".repeat"]],
    ["without its amounts", { type: "move", duration: 1 }, [".x", ".y"]],
    ["with endless turns", { type: "rotate", turns: 1 / 0, duration: 1 }, [".turns"]],
    ["with a negative scale", { type: "scale", scale: -1, duration: 1 }, [".scale"]],
    ["that fades nowhere", { type: "fade", to: "up", duration: 1 }, [".to"]],
    ["that fades without a direction", { type: "fade", duration: 1 }, [".to"]],
    ["that stays less than 0", { type: "draw", stay: -1, duration: 1 }, [".stay"]],
    ["that stays but does not appear", { type: "blink", stay: 1, duration: 1 }, [".stay"]],
    ["with an unknown easing", { type: "blink", duration: 1, easing: "bounce" }, [".easing"]],
    ["that is drawn nowhere", { type: "draw", to: "up", duration: 1 }, [".to"]],
    ["drawn in an unknown order", { type: "draw", order: "up", duration: 1 }, [".order"]],
    ["that turns into nothing", { type: "morph", duration: 1 }, [".d"]],
    ["that turns into no path data", { type: "morph", d: 5, duration: 1 }, [".d"]],
    ["with the amount of another", { type: "blink", x: 1, duration: 1 }, [".x"]],
  ])("%s is a ValidationError, with its place", (_, motion, places) => {
    expect(issuePaths(withMotion(motion)).sort()).toEqual(
      places.map((place) => `shapes.m.motion${place}`),
    );
  });

  it("is no morph for a text or an image, and has a d for a shape but none for a group", () => {
    const morph = { type: "morph", d: "M0 0L9 9", duration: 1 };
    const withRest = (rest: object) => {
      const data = withMotion(morph);
      Object.assign(data.shapes.m, rest);
      return issuePaths(data);
    };
    const src = "data:image/png;base64,AAAA";
    expect(withRest({ text: { value: "a", size: 9, family: "serif" } })).toEqual([
      "shapes.m.motion.type",
    ]);
    expect(withRest({ image: { src, width: 1, height: 1 } })).toEqual(["shapes.m.motion.type"]);
    expect(withRest({ groups: ["g"], groupMotions: { g: morph } })).toEqual([
      "shapes.m.groupMotions.g.d",
    ]);
    const { d: _d, ...ofAGroup } = morph;
    const data = withMotion({ type: "blink", duration: 1 });
    Object.assign(data.shapes.m, { groups: ["g"], groupMotions: { g: ofAGroup } });
    expect(JSON.parse(JSON.stringify(sceneToData(sceneAsSaved(data))))).toEqual(data);
  });

  it("is not in schema 1: there motion is an unknown property", () => {
    expect(issuePaths(withMotion({ type: "blink", duration: 1 }, 1))).toEqual(["shapes.m.motion"]);
  });
});

describe("sameValues", () => {
  const a = sampleScene().shapes.a as unknown as Shape;

  it("is true for a copy, whatever the order of the properties", () => {
    const copy = JSON.parse(JSON.stringify(a));
    expect(sameValues(a, copy)).toBe(true);
    const { style, ...rest } = copy;
    const reordered = { style: Object.fromEntries(Object.entries(style).reverse()), ...rest };
    expect(sameValues(a, reordered)).toBe(true);
  });

  it("counts a property that is undefined as left out", () => {
    expect(sameValues(a, { ...a, hidden: undefined })).toBe(true);
    expect(sameValues({ ...a, style: { ...a.style, lineWidth: undefined } }, a)).toBe(true);
  });

  const changes: [string, Partial<Shape>][] = [
    ["z", { z: "x" }],
    ["path data", { d: "M1 1L2 2" } as Partial<Shape>],
    ["a style", { style: { ...a.style, globalAlpha: 1 } }],
    ["the dash", { style: { ...a.style, lineDash: [2, 4] } }],
    ["a style added", { style: { ...a.style, strokeStyle: "#000" } }],
    ["transform", { transform: [1, 0, 0, 1, 5, 6] }],
    ["no transform", { transform: undefined }],
    ["hidden", { hidden: true }],
    ["locked", { locked: true }],
  ];
  for (const [what, change] of changes) {
    it(`is false when ${what} differs`, () => {
      expect(sameValues(a, { ...a, ...change })).toBe(false);
      expect(sameValues({ ...a, ...change }, a)).toBe(false);
    });
  }

  it("is false for a missing shape", () => {
    expect(sameValues(undefined, a)).toBe(false);
  });
});
