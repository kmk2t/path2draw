import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_MESSAGE_LENGTH, USAGE } from "./options.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const readmes = { "README.md": read("README.md"), "README.ja.md": read("README.ja.md") };

const optionsInUsage = [...USAGE.matchAll(/^\s+((?:-\w, )?--[\w-]+)/gm)].flatMap((m) =>
  (m[1] ?? "").split(", "),
);
const exitCodesInUsage = [...USAGE.matchAll(/^\s+(\d+)\s{2,}\S/gm)].map((m) => m[1] ?? "");

describe.each(Object.entries(readmes))("%s matches the CLI", (_name, text) => {
  it("documents every option in --help", () => {
    expect(optionsInUsage).toEqual(
      expect.arrayContaining(["--description", "--save", "--format", "--size", "--image"]),
    );
    expect(optionsInUsage).not.toContain("--lan");
    for (const option of optionsInUsage) expect(text).toContain(`\`${option}`);
  });

  it("documents every exit code in --help", () => {
    expect(exitCodesInUsage).toEqual(["0", "1", "2", "3", "124", "130"]);
    for (const code of exitCodesInUsage)
      expect(text).toMatch(new RegExp(`^\\| ${code}\\s+\\|`, "m"));
  });

  it("states the message limit and the default timeout", () => {
    expect(text).toContain(String(MAX_MESSAGE_LENGTH));
    expect(text).toContain("600");
    expect(text).toContain("86400");
  });

  it("installs the plugin from the marketplace path2draw and runs the command p2d", () => {
    expect(text).toContain("/plugin marketplace add kmk2t/path2draw\n");
    expect(text).toContain("/plugin install rakugaki@path2draw");
    expect(text).toContain("claude --plugin-dir plugins/rakugaki");
    expect(text).toContain("p2d --open --description");
    expect(text).not.toMatch(/npx github:|kmk2t\/rakugaki|rakugaki-plugin|dist\/cli\.js/);
  });

  it("has no absolute local paths", () => {
    expect(text).not.toMatch(/\/Users\/|\/home\/|C:\\\\Users/);
  });
});
