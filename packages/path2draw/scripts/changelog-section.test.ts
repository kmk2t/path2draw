import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("./changelog-section.mjs", import.meta.url));

describe("scripts/changelog-section.mjs", () => {
  it("prints the section of a version, and only that section", () => {
    const out = execFileSync("node", [script, "0.0.1"], { encoding: "utf8" });
    expect(out).toMatch(/^The first version on npm\./);
    expect(out).toContain("`p2d`");
    expect(out).not.toMatch(/^## /m);
    expect(out).not.toContain("[Unreleased]");
    expect(out).not.toContain("Keep a Changelog");
  });

  it("exits with 1 and prints nothing when the version has no section", () => {
    const run = spawnSync("node", [script, "9.9.9"], { encoding: "utf8" });
    expect(run.status).toBe(1);
    expect(run.stdout).toBe("");
  });

  it("does not take 0.0.2 for 0x0x2", () => {
    expect(spawnSync("node", [script, "0x0x2"], { encoding: "utf8" }).status).toBe(1);
  });
});
