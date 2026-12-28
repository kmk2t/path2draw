import { defineConfig } from "@mizchi/mutator";

export default defineConfig({
  include: ["src/**/*.ts"],
  vitestConfig: "vitest.mutator.config.ts",
  // With tsconfig.json, a mutant that leaves a name unused is a type error and never runs
  typecheckTsconfig: "tsconfig.mutator.json",
  // The text lists only the first mutants; the page of the report has them all
  reporters: ["text", "html"],
});
