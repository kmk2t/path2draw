import type { ValidationIssue } from "../publicInterface.ts";

export type Issue = ValidationIssue;

export class ValidationError extends Error {
  readonly issues: readonly Issue[];

  constructor(issues: readonly Issue[], message?: string) {
    super(message ?? issues.map((i) => `${i.path || "(root)"}: ${i.message}`).join("; "));
    this.name = "ValidationError";
    this.issues = issues;
  }
}

export function isValidationError(error: unknown): error is ValidationError {
  return (
    error instanceof ValidationError ||
    (error instanceof Error &&
      error.name === "ValidationError" &&
      "issues" in error &&
      Array.isArray(error.issues))
  );
}
