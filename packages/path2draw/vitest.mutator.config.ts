import { defineConfig } from "vitest/config";
import base from "./vitest.config.ts";

// The unit tests as the mutation tests run them (mutator.config.ts)
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    // The tests of scripts/ reach no code of src/
    include: ["src/**/*.test.ts"],
    // The tests of the tracing take many times longer in code that holds the mutants
    testTimeout: 60_000,
  },
});
