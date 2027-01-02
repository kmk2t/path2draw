import { describe, expect, it } from "vitest";
import { fixtures } from "../../testing/render/fixtures.ts";
import { sampleScene } from "../../testing/scene.ts";
import { validateScene, validateShape, validateStyle } from "../../testing/scenes.ts";
import { issuesOfPatch } from "./shapes.ts";

const validatePatch = (patch: unknown) => {
  const issues = issuesOfPatch(patch);
  return { ok: !issues.length, issues };
};

describe("the scenes of the tests (testing/render/fixtures.ts)", () => {
  it("there are 10 scenes, all valid", () => {
    for (const [name, scene] of Object.entries(fixtures)) {
      expect(validateScene(scene).ok, name).toBe(true);
    }
    expect(Object.keys(fixtures).length).toBeGreaterThanOrEqual(10);
  });
});

const issuesOf = (r: { ok: boolean; issues?: { path: string }[] }) =>
  r.ok ? [] : (r.issues ?? []).map((i) => i.path);

describe("validateScene", () => {
  it("a valid Scene passes", () => {
    expect(validateScene(sampleScene()).ok).toBe(true);
  });
  it("equal after a round trip through JSON and structuredClone", () => {
    const scene = sampleScene();
    expect(JSON.parse(JSON.stringify(scene))).toEqual(scene);
    expect(structuredClone(scene)).toEqual(scene);
    expect(validateScene(JSON.parse(JSON.stringify(scene))).ok).toBe(true);
    expect(validateScene(structuredClone(scene)).ok).toBe(true);
  });
  it("invalid input returns a reason (with location) and does not throw", () => {
    for (const bad of [null, 1, "x", [], undefined]) expect(validateScene(bad).ok).toBe(false);
    const scene = sampleScene() as unknown as Record<string, unknown>;
    scene.schema = 3;
    scene.width = Number.NaN;
    const r = validateScene(scene);
    expect(r.ok).toBe(false);
    expect(issuesOf(r)).toEqual(expect.arrayContaining(["schema", "width"]));
  });
  it("rejects unknown attributes and keys, an id mismatch, and broken shapes", () => {
    const s = JSON.parse(JSON.stringify(sampleScene()));
    s.extra = 1;
    s.shapes.a.id = "other";
    s.shapes.b.points = [1, 2, 3];
    s.shapes.b.style.lineWidth = -1;
    s.shapes.a.transform = [1, 2];
    const paths = issuesOf(validateScene(s));
    expect(paths).toEqual(
      expect.arrayContaining([
        "extra",
        "shapes.a.id",
        "shapes.b.points",
        "shapes.b.style.lineWidth",
        "shapes.a.transform",
      ]),
    );
  });
  it("__proto__ and similar IDs are rejected (protection against prototype pollution)", () => {
    const s = JSON.parse(
      `{"schema":1,"width":10,"height":10,"shapes":{"__proto__":{"type":"path","id":"__proto__","z":"V","d":"","style":{}}}}`,
    );
    expect(validateScene(s).ok).toBe(false);
  });
  it("a sparse array is rejected: its holes would not survive JSON", () => {
    const sparse: number[] = [];
    sparse[1] = 2;
    sparse.length = 4;
    const s = sampleScene();
    s.shapes.a.style.lineDash = sparse;
    expect(issuesOf(validateScene(s))).toEqual(["shapes.a.style.lineDash"]);
  });
  it("Infinity and NaN do not survive JSON, so validation rejects them too", () => {
    const s = sampleScene();
    const shape = s.shapes.b;
    if (shape?.type !== "stroke") throw new Error("fixture");
    shape.points = [0, Number.POSITIVE_INFINITY];
    expect(validateScene(s).ok).toBe(false);
  });
});

describe("validateShape and validatePatch", () => {
  const shape = { type: "path", id: "a", z: "V", d: "M0 0", style: {} };
  it("shape", () => {
    expect(validateShape(shape).ok).toBe(true);
    expect(validateShape({ ...shape, type: "text" }).ok).toBe(false);
    expect(validateShape({ ...shape, z: "a0" }).ok).toBe(false);
    expect(validateShape({ ...shape, points: [] }).ok).toBe(false);
  });
  it("hidden and locked: true or absent on a shape, true or null in props", () => {
    expect(validateShape({ ...shape, hidden: true, locked: true }).ok).toBe(true);
    for (const bad of [false, null, 1, "true"]) {
      expect(issuesOf(validateShape({ ...shape, hidden: bad, locked: bad }))).toEqual([
        "hidden",
        "locked",
      ]);
    }
    expect(validatePatch({ op: "update", id: "a", props: { hidden: null, locked: true } }).ok).toBe(
      true,
    );
    expect(
      issuesOf(validatePatch({ op: "update", id: "a", props: { hidden: false, locked: 0 } })),
    ).toEqual(["props.hidden", "props.locked"]);
  });
  it("patch", () => {
    expect(validatePatch({ op: "put", shape }).ok).toBe(true);
    expect(validatePatch({ op: "update", id: "a", props: { z: "W", transform: null } }).ok).toBe(
      true,
    );
    expect(validatePatch({ op: "delete", id: "a" }).ok).toBe(true);
    expect(validatePatch({ op: "update", id: "a", props: { id: "b" } }).ok).toBe(false);
    expect(validatePatch({ op: "update", id: "a", props: { type: "stroke" } }).ok).toBe(false);
    expect(validatePatch({ op: "delete" }).ok).toBe(false);
    expect(validatePatch({ op: "nop" }).ok).toBe(false);
    expect(validatePatch(null).ok).toBe(false);
  });
  it("text: on a path shape and in props, checked the same way", () => {
    const text = { value: "a\nb", size: 12, family: "monospace" };
    expect(validateShape({ ...shape, text }).ok).toBe(true);
    expect(validatePatch({ op: "put", shape: { ...shape, text } }).ok).toBe(true);
    expect(validatePatch({ op: "update", id: "a", props: { text } }).ok).toBe(true);
    expect(issuesOf(validateShape({ ...shape, text: { ...text, family: "Arial" } }))).toEqual([
      "text.family",
    ]);
    expect(
      issuesOf(validatePatch({ op: "update", id: "a", props: { text: { ...text, size: 0 } } })),
    ).toEqual(["props.text.size"]);
    expect(issuesOf(validatePatch({ op: "update", id: "a", props: { text: null } }))).toEqual([
      "props.text",
    ]);
  });
  it("image: on a path shape and in props, checked the same way", () => {
    const image = { src: "data:image/png;base64,AAAA", width: 4, height: 3 };
    expect(validateShape({ ...shape, image }).ok).toBe(true);
    expect(validatePatch({ op: "put", shape: { ...shape, image } }).ok).toBe(true);
    expect(validatePatch({ op: "update", id: "a", props: { image } }).ok).toBe(true);
    expect(
      issuesOf(validateShape({ ...shape, image: { ...image, src: "http://example.com/a.png" } })),
    ).toEqual(["image.src"]);
    expect(
      issuesOf(validatePatch({ op: "update", id: "a", props: { image: { ...image, width: 0 } } })),
    ).toEqual(["props.image.width"]);
    expect(issuesOf(validatePatch({ op: "update", id: "a", props: { image: null } }))).toEqual([
      "props.image",
    ]);
  });
});

describe("validateStyle", () => {
  it("accepts a part of a style, also with undefined values", () => {
    expect(validateStyle({}).ok).toBe(true);
    expect(validateStyle({ strokeStyle: "#c33", lineWidth: 1, lineDash: [] }).ok).toBe(true);
    expect(validateStyle({ fillStyle: undefined }).ok).toBe(true);
    expect(validateStyle({ lineWidth: 0 }).ok).toBe(false);
  });
  it("reports where the problem is, with machine-readable codes, starting with `style`", () => {
    const r = validateStyle({
      lineWidth: -1,
      globalAlpha: 2,
      colour: "#fff",
      strokeStyle: "a".repeat(201),
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.issues.map((i) => [i.path, i.code])).toEqual(
      expect.arrayContaining([
        ["style.lineWidth", "out_of_range"],
        ["style.globalAlpha", "out_of_range"],
        ["style.colour", "unknown_property"],
        ["style.strokeStyle", "out_of_range"],
      ]),
    );
    for (const bad of [null, 1, "x", [], undefined]) expect(validateStyle(bad).ok).toBe(false);
  });

  it("rejects background longer than 200 characters in validateScene", () => {
    const s = { ...sampleScene(), background: "a".repeat(201) };
    const r = validateScene(s);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ path: "background", code: "out_of_range" }),
        ]),
      );
    }
  });
});
