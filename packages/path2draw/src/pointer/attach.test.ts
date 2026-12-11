import { describe, expectTypeOf, it } from "vitest";
// colocation-ignore: PathStyle must stay the same type as the style of the scene format, which src/core defines
import type { Style } from "../core/index.ts";
import type { Drawing, PathStyle } from "./attach.ts";

describe("PathStyle", () => {
  it("is the style of the scene format under a name of the main entry", () => {
    expectTypeOf<PathStyle>().toEqualTypeOf<Style>();
  });

  it("is what add and preview take and what get().style returns", () => {
    expectTypeOf<Drawing["add"]>().parameter(1).toEqualTypeOf<PathStyle | undefined>();
    expectTypeOf<NonNullable<ReturnType<Drawing["get"]>>["style"]>().toEqualTypeOf<PathStyle>();
    expectTypeOf<NonNullable<ReturnType<Drawing["get"]>>["transform"]>().toEqualTypeOf<DOMMatrix>();
  });

  it("a style kept in a variable is accepted when it has the type, and an object literal still needs none", () => {
    const check = (drawing: Drawing): void => {
      const typed: PathStyle = { strokeStyle: "#111", lineCap: "round" };
      const satisfied = { strokeStyle: "#111", lineCap: "round" } satisfies PathStyle;
      const widened = { strokeStyle: "#111", lineCap: "round" };
      drawing.add("M0 0L10 10", typed);
      drawing.add("M0 0L10 10", satisfied);
      drawing.add("M0 0L10 10", { strokeStyle: "#111", lineCap: "round" });
      drawing.preview("M0 0L10 10", typed);
      expectTypeOf(widened).not.toExtend<PathStyle>();
    };
    expectTypeOf(check).toBeFunction();
  });
});
