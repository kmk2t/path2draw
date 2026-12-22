import { describe, expect, it } from "vitest";
import {
  classify,
  counts,
  latestTag,
  nextTag,
  readChangelog,
  render,

  // @ts-expect-error the script has no types
} from "./release-summary.mjs";

const pr = (number: number, sha: string, labels: string[] = []) => ({
  number,
  title: `change ${number}`,
  url: `https://github.com/kmk2t/path2draw/pull/${number}`,
  labels: labels.map((name) => ({ name })),
  mergeCommit: { oid: sha },
});

describe("nextTag", () => {
  it("raises the latest tag by version, not by name, as release.yml does", () => {
    const tags = ["v0.0.2", "v0.0.10", "v0.0.9", "other-v1.0.0", "v0.1.0-rc.1"];
    expect(latestTag(tags)).toBe("v0.0.10");
    expect(nextTag(tags, "patch")).toBe("v0.0.11");
    expect(nextTag(tags, "minor")).toBe("v0.1.0");
    expect(nextTag(tags, "major")).toBe("v1.0.0");
  });

  it("gives v0.0.1 when there is no tag, whatever the bump", () => {
    expect(nextTag([], "minor")).toBe("v0.0.1");
  });

  it("fails on another bump", () => {
    expect(() => nextTag(["v0.0.1"], "huge")).toThrow(/patch, minor or major/);
  });
});

describe("classify and counts", () => {
  const commits = [
    { sha: "a1", subject: "change 1 (#1)" },
    { sha: "b2", subject: "change 2 (#2)" },
    { sha: "c3", subject: "change 3 (#3)" },
    { sha: "d4", subject: "a commit pushed without a pull request" },
  ];
  const prs = [
    pr(1, "a1", ["new-feature"]),
    pr(2, "b2", ["breaking-change", "new-feature"]),
    pr(3, "c3", ["bug"]),
    pr(9, "zz", ["breaking-change"]),
  ];

  it("groups the commits by the labels of their pull requests", () => {
    const groups = classify(commits, prs);
    expect(groups.breaking.map((p: { number: number }) => p.number)).toEqual([2]);
    expect(groups.feature.map((p: { number: number }) => p.number)).toEqual([1]);
    expect(groups.other.map((p: { number: number }) => p.number)).toEqual([3]);
    expect(groups.direct).toEqual([{ sha: "d4", title: "a commit pushed without a pull request" }]);
  });

  it("counts them by label, and points to no bump", () => {
    expect(counts(classify(commits, prs))).toBe(
      "1 breaking-change, 1 new-feature, 1 with no release label, 1 commit(s) of no pull request",
    );
    expect(counts(classify([], prs))).toBe("nothing was merged since the latest tag");
  });
});

describe("readChangelog", () => {
  it("reads the latest version and whether [Unreleased] has text", () => {
    const text = "# Changelog\n\n## [Unreleased]\n\n- a fix\n\n## [0.0.1]\n\nfirst\n";
    expect(readChangelog(text)).toEqual({ latest: "0.0.1", unreleased: true });
    const named = "# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2026-12-11\n\n- x\n";
    expect(readChangelog(named)).toEqual({ latest: "0.1.0", unreleased: false });
  });
});

describe("render", () => {
  const base = {
    repo: "kmk2t/path2draw",
    commit: "359fa85aaaaaaaa",
    latest: "v0.0.2",
    next: { patch: "v0.0.3", minor: "v0.1.0", major: "v1.0.0" },
    workflows: {},
  };

  it("lists the pull requests with their URLs under their labels", () => {
    const text = render({
      ...base,
      groups: classify([{ sha: "a1", subject: "x" }], [pr(1, "a1", ["new-feature", "bug"])]),
      changelog: { latest: "0.0.1", unreleased: true },
    });
    expect(text).toContain(
      "came in: 0 breaking-change, 1 new-feature, 0 with no release label, 0 commit(s) of no pull request. The bump is patch unless the maintainer asked for another.",
    );
    expect(text).not.toMatch(/suggest|point to/);
    expect(text).toContain("## New features (new-feature): 1\n- #1 change 1 [bug]\n");
    expect(text).toContain("https://github.com/kmk2t/path2draw/pull/1");
    expect(text).toContain("name the chosen version there before the release");
  });

  it("says which bump the version in CHANGELOG.md is", () => {
    const text = render({
      ...base,
      groups: classify([], []),
      changelog: { latest: "0.1.0", unreleased: false },
    });
    expect(text).toContain("[0.1.0] is ready for bump=minor");
    expect(text).toContain("came in: nothing was merged since the latest tag");
  });

  it("lists what changed for users between the latest tag and main, with the label of each", () => {
    const text = render({
      ...base,
      groups: classify([], []),
      changelog: { latest: "0.0.2", unreleased: true },
      compared: {
        labels: ["new-feature"],
        changes: [
          { label: "new-feature", text: "`path2draw:rotateTool`: a new function" },
          {
            label: undefined,
            text: "`path2draw:DrawOptions.width`: a new optional property (no label)",
          },
        ],
        notes: ["the library was not compared: the base has no surface.md"],
      },
    });
    expect(text).toContain(
      [
        "## What changed for users since v0.0.2, compared directly",
        "- [new-feature] `path2draw:rotateTool`: a new function",
        "- `path2draw:DrawOptions.width`: a new optional property (no label)",
        "- note: the library was not compared: the base has no surface.md",
      ].join("\n"),
    );
  });
});
