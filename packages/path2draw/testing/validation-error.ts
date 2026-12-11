import { expect } from "vitest";

export const validationError = () =>
  expect.objectContaining({ name: "ValidationError", issues: expect.any(Array) });

export interface ValidationErrorLike extends Error {
  issues: readonly { path: string; code?: string; offset?: number; message?: string }[];
}

export const isValidationError = (error: unknown): error is ValidationErrorLike =>
  error instanceof Error &&
  error.name === "ValidationError" &&
  Array.isArray((error as { issues?: unknown }).issues);
