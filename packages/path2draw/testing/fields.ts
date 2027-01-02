/** The fields and the values that the module takes in a drawing, told by what it refuses. */
import { readFileSync } from "node:fs";
import type { ValidationIssue } from "../src/publicInterface.ts";
import { type Checked, validateScene, validateShape } from "./scenes.ts";

/** Each field that the module knows has its name here */
const SOURCE = new URL("../../../crates/path2draw/src/scene/value.rs", import.meta.url);
const [, LIST = ""] = /^names! \{$(.*?)^\}$/ms.exec(readFileSync(SOURCE, "utf8")) ?? [];
const NAMES = [...LIST.matchAll(/"(\w+)"/g)].map(([, name]) => name as string);

const everything = (known: object): object => ({
  ...Object.fromEntries(NAMES.map((name) => [name, null])),
  ...known,
});
const issuesOf = (result: Checked): ValidationIssue[] => (result.ok ? [] : result.issues);

/** The names of those fields that are known in the object at `path` */
function known(path: string, result: Checked): string[] {
  const unknown = new Set(
    issuesOf(result)
      .filter(({ code }) => code === "unknown_property")
      .map((issue) => issue.path),
  );
  return NAMES.filter((name) => !unknown.has(path + name)).sort();
}

const inShape = (name: string, value: object): Checked =>
  validateShape({ type: "path", id: "a", z: "V", d: "", style: {}, [name]: value });

const oneOf = (path: string, result: Checked): string[] => {
  const { message } = issuesOf(result).find((issue) => issue.path === path) as ValidationIssue;
  return message.replace("one of ", "").split(" / ");
};

const motionTypes = oneOf("motion.type", inShape("motion", { type: null }));
const faded = { type: "fade", to: null, repeat: null, easing: null };
const style = inShape("style", { fillRule: null, lineCap: null, lineJoin: null });
const motion = inShape("motion", faded);

export const VALUES = {
  filter: oneOf("filter[0].type", inShape("filter", [{ type: null }])),
  fillRule: oneOf("style.fillRule", style),
  lineCap: oneOf("style.lineCap", style),
  lineJoin: oneOf("style.lineJoin", style),
  family: oneOf("text.family", inShape("text", { family: null })),
  to: oneOf("motion.to", motion),
  easing: oneOf("motion.easing", motion),
  repeat: oneOf("motion.repeat", motion),
};

export const KEYS = {
  drawing: known("", validateScene(everything({ schema: 2 }))),
  shape: known("", validateShape(everything({ type: "path" }))),
  style: known("style.", inShape("style", everything({}))),
  text: known("text.", inShape("text", everything({}))),
  image: known("image.", inShape("image", everything({}))),
  filter: known("filter[0].", inShape("filter", [everything({})])),
  motion: Object.fromEntries(
    motionTypes.map((type) => [type, known("motion.", inShape("motion", everything({ type })))]),
  ),
};
