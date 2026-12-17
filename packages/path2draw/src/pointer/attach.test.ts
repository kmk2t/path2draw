import { describe, expectTypeOf, it } from "vitest";
// colocation-ignore: PathStyle must stay the same type as the style of the scene format, which src/core defines
import type { Style } from "../core/index.ts";
import type { Drawing, PathStyle } from "./attach.ts";
import type { ShapeData } from "./index.ts";

describe("PathStyle", () => {
  it("is the style of the scene format under a name of the main entry", () => {
    expectTypeOf<PathStyle>().toEqualTypeOf<Style>();
  });

  it("is the style of a shape that drawing.shapes gives", () => {
    expectTypeOf<ShapeData["style"]>().toEqualTypeOf<PathStyle>();
  });

  it("a style kept in a variable is accepted when it has the type, and an object literal still needs none", () => {
    const check = (drawing: Drawing): void => {
      const typed: PathStyle = { strokeStyle: "#111", lineCap: "round" };
      const satisfied = { strokeStyle: "#111", lineCap: "round" } satisfies PathStyle;
      const widened = { strokeStyle: "#111", lineCap: "round" };
      drawing.update([{ id: "a", d: "M0 0L10 10", style: typed }]);
      drawing.update([{ id: "b", d: "M0 0L10 10", style: satisfied }]);
      drawing.update([
        { id: "c", d: "M0 0L10 10", style: { strokeStyle: "#111", lineCap: "round" } },
      ]);
      drawing.preview({ d: "M0 0L10 10", style: typed });
      expectTypeOf(widened).not.toExtend<PathStyle>();
    };
    expectTypeOf(check).toBeFunction();
  });
});
