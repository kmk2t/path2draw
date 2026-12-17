import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
// @ts-expect-error the script has no types
import { parseSurface } from "../packages/path2draw/scripts/surface-parse.mjs";
// @ts-expect-error the script has no types
import { renderSurface, surfaceLines } from "./api-surface.mjs";

const text = (t: string) => ({ kind: "Content", text: t });

const model = {
  members: [
    {
      members: [
        {
          kind: "Function",
          name: "draw",
          excerptTokens: [
            text("export declare function draw(canvas: "),
            text("HTMLCanvasElement"),
            text(", options?: "),
            { kind: "Reference", text: "DrawOptions" },
            text("): "),
            { kind: "Reference", text: "Drawing" },
            text(";"),
          ],
          parameters: [
            {
              parameterName: "canvas",
              parameterTypeTokenRange: { startIndex: 1, endIndex: 2 },
              isOptional: false,
            },
            {
              parameterName: "options",
              parameterTypeTokenRange: { startIndex: 3, endIndex: 4 },
              isOptional: true,
            },
          ],
          returnTypeTokenRange: { startIndex: 5, endIndex: 6 },
        },
        {
          kind: "Interface",
          name: "DrawOptions",
          excerptTokens: [text("export interface DrawOptions extends "), text("Base")],
          extendsTokenRanges: [{ startIndex: 1, endIndex: 2 }],
          members: [
            {
              kind: "PropertySignature",
              name: "fit",
              excerptTokens: [text("readonly fit?: "), text('"contain"\n  | "width"'), text(";")],
              propertyTypeTokenRange: { startIndex: 1, endIndex: 2 },
              isOptional: true,
              isReadonly: true,
            },
          ],
        },
        {
          kind: "Class",
          name: "ValidationError",
          excerptTokens: [text("export declare class ValidationError extends "), text("Error")],
          extendsTokenRange: { startIndex: 1, endIndex: 2 },
          implementsTokenRanges: [],
          members: [
            {
              kind: "Constructor",
              excerptTokens: [text("constructor(message?: "), text("string"), text(");")],
              parameters: [
                {
                  parameterName: "message",
                  parameterTypeTokenRange: { startIndex: 1, endIndex: 2 },
                  isOptional: true,
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

it("writes one line for each name, parameter, return type, heritage and member, sorted", () => {
  expect(surfaceLines([{ importName: "path2draw", model }])).toEqual([
    "path2draw:DrawOptions interface",
    'path2draw:DrawOptions.fit property readonly?: "contain" | "width"',
    "path2draw:DrawOptions[extends] extends: Base",
    "path2draw:ValidationError class",
    "path2draw:ValidationError.constructor constructor",
    "path2draw:ValidationError.constructor(1) param message?: string",
    "path2draw:ValidationError[extends] extends: Error",
    "path2draw:draw function",
    "path2draw:draw() returns: Drawing",
    "path2draw:draw(1) param canvas: HTMLCanvasElement",
    "path2draw:draw(2) param options?: DrawOptions",
  ]);
});

it("reads back what it writes", () => {
  const records = parseSurface(renderSurface([{ importName: "path2draw", model }]));
  expect(records.get("path2draw:DrawOptions.fit")).toEqual({
    key: "path2draw:DrawOptions.fit",
    kind: "property",
    readonly: true,
    name: undefined,
    optional: true,
    type: '"contain" | "width"',
  });
  expect(records.get("path2draw:draw(2)")).toMatchObject({
    kind: "param",
    name: "options",
    optional: true,
    type: "DrawOptions",
  });
  expect(records.get("path2draw:DrawOptions[extends]")).toMatchObject({ type: "Base" });
});

it("reads every line of docs/reference/surface.md", () => {
  const page = readFileSync(
    new URL("../packages/path2draw/docs/reference/surface.md", import.meta.url),
    "utf8",
  );
  const lines = page.split("```text\n")[1]?.split("\n```")[0]?.split("\n") ?? [];
  const records = parseSurface(page);
  expect(records.size).toBe(lines.length);
  expect(records.get("path2draw:Drawing.shapes")).toMatchObject({
    kind: "property",
    readonly: true,
    type: "readonly ShapeData[]",
  });
});

it("fails on a line it cannot read", () => {
  expect(() => parseSurface("```text\npath2draw:draw\n```\n")).toThrow(
    /cannot read: path2draw:draw$/,
  );
});
