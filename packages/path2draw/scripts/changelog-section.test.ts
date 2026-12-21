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

  it("does not take 0.0.1 for 0x0x1", () => {
    expect(spawnSync("node", [script, "0x0x1"], { encoding: "utf8" }).status).toBe(1);
  });

  it("treats a version as plain text, not as a pattern", () => {
    for (const version of ["0.*", "0.0.1|9", "(", "[", "\\", "0.0.1]( |$)", "^0.0.1"]) {
      const run = spawnSync("node", [script, version], { encoding: "utf8" });
      expect({ version, status: run.status, stdout: run.stdout, stderr: run.stderr }).toEqual({
        version,
        status: 1,
        stdout: "",
        stderr: "",
      });
    }
  });

  it("does not take a longer or shorter version for 0.0.10", () => {
    expect(spawnSync("node", [script, "0.0"], { encoding: "utf8" }).status).toBe(1);
    expect(spawnSync("node", [script, "0.0.1"], { encoding: "utf8" }).status).toBe(0);
    expect(spawnSync("node", [script, "0.0.100"], { encoding: "utf8" }).status).toBe(1);
  });
});
