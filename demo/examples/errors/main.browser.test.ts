import { draw, isValidationError, ValidationError } from "path2draw";
import { describe, expect, it } from "vitest";
import { $, openPage } from "../../testing/page.ts";
import html from "./index.html?raw";

const submit = (value: string) => {
  $<HTMLInputElement>("#d").value = value;
  $<HTMLFormElement>("#form").requestSubmit();
};

const thrownBy = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("nothing was thrown");
};

describe("the page errors", () => {
  it("adds valid path data, and says where invalid path data fails without writing it", async () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    await import("./main.ts");
    const status = $("#status");

    submit("M 100 100 L 400 300");
    expect(status.textContent).toBe("Added. Shapes: 1.");

    submit("M 0 0 L x");
    expect(status.textContent).toMatch(/^Not added \(d, invalid_path, offset 8\): .+/);
    submit("M 0 0 L 10 10");
    expect(status.textContent).toBe("Added. Shapes: 2.");
    expect(canvas.isConnected).toBe(true);
  });

  it("throws a ValidationError that isValidationError recognizes, for path data, a style and saved data", () => {
    const canvas = openPage(html) as HTMLCanvasElement;
    const drawing = draw(canvas, { width: 800, height: 600 });

    const path = thrownBy(() => drawing.update([{ id: "bad", d: "M 0 0 L x" }]));
    expect(isValidationError(path)).toBe(true);
    expect(path).toBeInstanceOf(ValidationError);
    if (!isValidationError(path)) return;
    expect(path.name).toBe("ValidationError");
    expect(path.issues[0]).toMatchObject({ path: "d", code: "invalid_path", offset: 8 });
    expect(typeof path.issues[0]?.message).toBe("string");
    expect(drawing.shapes.length).toBe(0);

    const style = thrownBy(() =>
      drawing.update([{ id: "wide", d: "M 0 0 L 10 10", style: { lineWidth: -1 } }]),
    );
    expect(isValidationError(style)).toBe(true);
    expect(drawing.shapes.length).toBe(0);

    const data = thrownBy(() => draw(canvas, { data: "not saved data" as never }));
    expect(isValidationError(data)).toBe(true);

    expect(isValidationError(new Error("other"))).toBe(false);
    expect(isValidationError(null)).toBe(false);
    drawing.destroy();
  });
});
