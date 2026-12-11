import { describe, expect, it } from "vitest";
import { isValidationError, ValidationError } from "./result.ts";

describe("isValidationError", () => {
  it("is true for a ValidationError, and gives issues its structured fields", () => {
    const error: unknown = new ValidationError(
      [{ path: "d", code: "invalid_path", offset: 4, message: "bad" }],
      "d: bad (at character 5 of 10)",
    );
    expect(isValidationError(error)).toBe(true);
    if (!isValidationError(error)) throw error;
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.issues[0]).toEqual({
      path: "d",
      code: "invalid_path",
      offset: 4,
      message: "bad",
    });
    expect(error.message).toBe("d: bad (at character 5 of 10)");
  });

  it("is true for the same error from another copy of the library (same name, has issues)", () => {
    const other = Object.assign(new Error("d: bad"), {
      name: "ValidationError",
      issues: [{ path: "d", message: "bad" }],
    });
    expect(isValidationError(other)).toBe(true);
  });

  it("is false for other errors and for values that are not errors", () => {
    expect(isValidationError(new TypeError("no"))).toBe(false);
    expect(isValidationError(Object.assign(new Error("no"), { name: "ValidationError" }))).toBe(
      false,
    );
    expect(isValidationError({ name: "ValidationError", issues: [] })).toBe(false);
    expect(isValidationError("ValidationError")).toBe(false);
    expect(isValidationError(null)).toBe(false);
    expect(isValidationError(undefined)).toBe(false);
  });
});
