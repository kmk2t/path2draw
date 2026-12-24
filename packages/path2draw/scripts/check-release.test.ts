import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error the script has no types
import { checkRelease, nextTagStep } from "./check-release.mjs";

type Input = {
  release: string;
  publish: string;
  ci: string;
  labels: string;
  actions: string[];
  packageJsons: Record<string, string>;
  install: string;
  changelog: string;
  contributing: string;
};

const PIN = "@0123456789abcdef0123456789abcdef01234567";
const RELEASE_FIX = "contains(github.event.pull_request.labels.*.name, 'release:fix')";
const FULL = `inputs.full || ${RELEASE_FIX}`;
const CHANGES_ONLY = `github.event_name == 'pull_request' && !inputs.full && !${RELEASE_FIX}`;
const CHANGED_OR_FULL = `!cancelled() && (${FULL} || needs.browser-test-changes.outputs.has-tests == 'true')`;
const REQUIRED_BROWSER_NEEDS = "needs: [browser-test-changes, browser-demo, browser-examples]";

const NEXT_TAG = `set -euo pipefail
gh api tags > "$RUNNER_TEMP/tags.txt"
latest=$(cut -d ' ' -f 2 "$RUNNER_TEMP/tags.txt" | sort -V | tail -n 1)
if [ -z "$latest" ]; then
  tag=v0.0.1
else
  IFS=. read -r major minor patch <<< "\${latest#v}"
  case "$BUMP" in
    major) tag="v$((major + 1)).0.0" ;;
    minor) tag="v\${major}.$((minor + 1)).0" ;;
    patch) tag="v\${major}.\${minor}.$((patch + 1))" ;;
    *) exit 1 ;;
  esac
fi
existing=$(awk -v sha="$GITHUB_SHA" '$1 == sha { print $2 }' "$RUNNER_TEMP/tags.txt" | sort -V | tail -n 1)
printf 'tag=%s\\nexisting=%s\\n' "$tag" "$existing" >> "$GITHUB_OUTPUT"`;

const RELEASE = `name: Release
on:
  workflow_dispatch:
    inputs:
      bump:
        type: choice
        options: [patch, minor, major]
        default: patch
      dry_run:
        type: boolean
        default: false

permissions:
  contents: read

jobs:
  guard:
    if: github.ref != 'refs/heads/main' && !inputs.dry_run
    runs-on: ubuntu-latest
  ci:
    needs: guard
    permissions:
      contents: read
      pull-requests: read
    uses: ./.github/workflows/ci.yml
    with:
      full: true
    secrets: inherit
  tag:
    needs: ci
    permissions:
      contents: write
      actions: write
    steps:
      - uses: actions/checkout${PIN}
      - name: Pick the next tag
        run: |
${NEXT_TAG.replace(/^/gm, "          ")}
      - name: Make the tag, and start Publish on it
        if: \${{ !inputs.dry_run }}
        run: |
          gh api repos/x/git/refs -f "ref=refs/tags/$TAG" -f "sha=$GITHUB_SHA"
          gh workflow run publish.yml --repo "$GITHUB_REPOSITORY" --ref "$TAG"
`;

const CI = `name: CI
on:
  pull_request:
    types: [opened, synchronize, reopened, labeled]
  workflow_call:
    inputs:
      full:
        type: boolean

permissions:
  contents: read

jobs:
  check:
    permissions:
      contents: read
      pull-requests: read
    runs-on: ubuntu-latest
  browser-test-changes:
    if: \${{ ${CHANGES_ONLY} }}
    runs-on: ubuntu-latest
  browser-demo:
    if: \${{ ${CHANGED_OR_FULL} }}
    runs-on: ubuntu-latest
  browser-examples:
    if: \${{ ${FULL} }}
    runs-on: ubuntu-latest
  browser:
    ${REQUIRED_BROWSER_NEEDS}
    if: >-
      \${{ !cancelled() && (${FULL} ||
        (github.event_name == 'pull_request' &&
          (needs.browser-test-changes.result != 'success' || needs.browser-test-changes.outputs.has-tests != 'false'))) }}
    runs-on: ubuntu-latest
  demo-shots:
    if: \${{ ${FULL} }}
    runs-on: ubuntu-latest
`;

const LABELS = `name: Release labels
on:
  pull_request:
    types: [opened, synchronize, reopened]

permissions: {}

jobs:
  detect:
    permissions:
      contents: read
    steps:
      - uses: actions/checkout${PIN}
        with:
          persist-credentials: false
      - run: node packages/path2draw/scripts/release-labels.mjs "$base" "$HEAD_SHA" --github
  label:
    needs: detect
    if: github.event.pull_request.head.repo.full_name == github.repository
    permissions:
      pull-requests: write
    steps:
      - run: gh api --method POST "repos/$REPO/issues/$NUMBER/labels" -f "labels[]=$name"
`;

const CONTRIBUTING = `# Contributing

## Development

See the section CI (the label \`release:fix\` is there).

## CI

The label \`release:fix\` runs the full CI on a pull request.

### Details

More about the full CI.

## Layout
`;

const PUBLISH_STEP = '      - run: npm publish "$RUNNER_TEMP/tarball/path2draw-$VERSION.tgz"\n';

const PUBLISH = `name: Publish
on:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  publish:
    if: startsWith(github.ref, 'refs/tags/v')
    permissions:
      id-token: write
    steps:
      - run: |
          [[ "$version" =~ ^[0-9]+\\.[0-9]+\\.[0-9]+$ ]]
          npm version "$version" --no-git-tag-version --workspace packages/path2draw --no-workspaces-update
      - run: bun run build
      - run: node scripts/pack-publish.mjs "$RUNNER_TEMP/tarball"
      - uses: actions/upload-artifact${PIN}
${PUBLISH_STEP}  release:
    needs: publish
    permissions:
      contents: write
    steps:
      - uses: actions/download-artifact${PIN}
      - run: |
          gh release create "v\${{ needs.publish.outputs.version }}" --verify-tag
          gh release upload "$TAG" x.tgz --clobber
`;

function input(): Input {
  return {
    release: RELEASE,
    publish: PUBLISH,
    ci: CI,
    labels: LABELS,
    actions: [`runs:\n  steps:\n    - uses: oven-sh/setup-bun${PIN}\n`],
    packageJsons: {
      "packages/path2draw": '{ "version": "0.0.0" }',
      demo: "{}",
      ".": "{}",
    },
    install:
      "pnpm add https://github.com/kmk2t/path2draw/releases/download/v0.0.2/path2draw-0.0.2.tgz\n",
    changelog: "## [Unreleased]\n\n## [0.0.2] - 2026-01-02\n\n## [0.0.1] - 2026-01-01\n",
    contributing: CONTRIBUTING,
  };
}

/** The problems after `field` of the input has `from` changed to `to`. */
function problemsWith(
  field: "release" | "publish" | "ci" | "labels" | "install" | "contributing",
  from: string,
  to: string,
) {
  const changed = input();
  if (!changed[field].includes(from)) throw new Error(`${field} has no ${from}`);
  changed[field] = changed[field].replace(from, to);
  return checkRelease(changed);
}

it("finds nothing wrong in workflows and versions that keep every rule", () => {
  expect(checkRelease(input())).toEqual([]);
});

describe("the release workflow (release.yml)", () => {
  it("is started by hand only, with bump (patch by default) and dry_run (false by default)", () => {
    expect(problemsWith("release", "on:\n", "on:\n  push:\n")).toEqual([
      "release.yml: is not started by hand only (workflow_dispatch)",
    ]);
    expect(problemsWith("release", "default: patch", "default: minor")).toEqual([
      "release.yml: bump is not patch, minor or major with patch by default",
    ]);
    expect(problemsWith("release", "default: false", "default: true")).toEqual([
      "release.yml: dry_run is not a boolean, false by default",
    ]);
  });

  it("runs the checks of CI first, and a real release only from main", () => {
    expect(problemsWith("release", "uses: ./.github/workflows/ci.yml", "runs-on: x")).toEqual([
      "release.yml: the job ci does not run ci.yml",
    ]);
    expect(problemsWith("release", "github.ref != 'refs/heads/main' && ", "")).toEqual([
      "release.yml: the job guard does not stop a real release that is not from main",
    ]);
    expect(problemsWith("release", "needs: ci", "needs: guard")).toEqual([
      "release.yml: the job tag does not need ci",
    ]);
    expect(problemsWith("ci", "  workflow_call:\n", "  workflow_call: {}\n")).toEqual([
      "release.yml: ci.yml cannot be called (workflow_call)",
    ]);
  });

  it("runs the browser jobs of CI (full: true)", () => {
    expect(problemsWith("release", "full: true", "full: false")).toEqual([
      "release.yml: the job ci does not run the browser jobs of CI (full: true)",
    ]);
  });

  it("makes the tag and starts Publish on it only when it is not a dry run", () => {
    expect(problemsWith("release", `        if: \${{ !inputs.dry_run }}\n`, "")).toEqual([
      "release.yml: the tag is made in a dry run too",
    ]);
    expect(
      problemsWith(
        "release",
        'gh workflow run publish.yml --repo "$GITHUB_REPOSITORY" --ref "$TAG"',
        "",
      ),
    ).toEqual(["release.yml: Publish is not started on the tag"]);
  });

  describe("the step that picks the next tag", () => {
    it("is the script of the step, without its indent", () => {
      expect(nextTagStep(RELEASE)).toBe(NEXT_TAG);
    });

    it("fails when the step no longer gives the next patch", () => {
      expect(problemsWith("release", "$((patch + 1))", "$((patch))")).toEqual([
        expect.stringContaining("no longer takes the next patch of the latest tag"),
        expect.stringContaining("no longer gives v0.0.10 after v0.0.9"),
        expect.stringContaining("no longer names the tag this commit has already"),
      ]);
    });

    it("fails when the step sorts the tags by name", () => {
      expect(
        problemsWith(
          "release",
          '-f 2 "$RUNNER_TEMP/tags.txt" | sort -V',
          '-f 2 "$RUNNER_TEMP/tags.txt" | sort',
        ),
      ).toEqual([
        expect.stringContaining("no longer takes the next patch of the latest tag, by version"),
        expect.stringContaining("no longer names the tag this commit has already"),
      ]);
    });

    it("fails when the step takes a bump that is not patch, minor or major", () => {
      expect(problemsWith("release", "*) exit 1 ;;", "*) tag=v9.9.9 ;;")).toEqual([
        expect.stringContaining("no longer refuses a bump that is not patch, minor or major"),
      ]);
    });
  });

  it("gives the job that runs ci.yml every permission a job of ci.yml asks for", () => {
    const missing =
      "release.yml: the job ci does not give pull-requests: read, which ci.yml asks for: Release would not start";
    expect(
      problemsWith(
        "release",
        "      contents: read\n      pull-requests: read\n    uses:",
        "      contents: read\n    uses:",
      ),
    ).toEqual([missing]);
    // Without its own permissions, the job has those of release.yml (contents: read).
    expect(
      problemsWith(
        "release",
        "    permissions:\n      contents: read\n      pull-requests: read\n    uses:",
        "    uses:",
      ),
    ).toEqual([missing]);
    expect(
      problemsWith(
        "release",
        "    permissions:\n      contents: read\n      pull-requests: read\n    uses:",
        "    permissions: {}\n    uses:",
      ),
    ).toEqual([
      "release.yml: the job ci does not give contents: read, which ci.yml asks for: Release would not start",
      missing,
    ]);
    expect(
      problemsWith("ci", "      pull-requests: read\n", "      pull-requests: write\n"),
    ).toEqual([
      "release.yml: the job ci does not give pull-requests: write, which ci.yml asks for: Release would not start",
    ]);
    expect(
      problemsWith("ci", "permissions:\n  contents: read\n", "permissions:\n  actions: read\n"),
    ).toEqual([
      "release.yml: the job ci does not give actions: read, which ci.yml asks for: Release would not start",
    ]);
  });

  it("gives write permissions to the tag job only: the tag, and starting Publish", () => {
    expect(problemsWith("release", "  contents: read\n", "  contents: write\n")).toEqual([
      "release.yml: gives write permissions to every job",
      "release.yml: has write permissions other than those of the job tag",
    ]);
    expect(problemsWith("release", "      actions: write\n", "")).toEqual([
      "release.yml: has write permissions other than those of the job tag",
      "release.yml: the job tag cannot write the tag (contents) and start Publish (actions)",
    ]);
  });
});

describe("the CI workflow (ci.yml)", () => {
  it("runs on pull request changes and labels and cannot be run by hand", () => {
    expect(problemsWith("ci", ", labeled]", "]")).toEqual([
      "ci.yml: a pull request does not run it again when it gets a label (release:fix)",
    ]);
    expect(
      problemsWith("ci", "  workflow_call:\n", "  workflow_dispatch:\n  workflow_call:\n"),
    ).toEqual(["ci.yml: can be run by hand"]);
  });

  it("selects changed browser tests only on pull requests outside the full CI", () => {
    expect(
      problemsWith("ci", CHANGES_ONLY, `github.event_name == 'pull_request' && !inputs.full`),
    ).toEqual(["ci.yml: the job browser-test-changes does not skip full CI"]);
  });

  it("runs example page tests with full: true, release:fix or changed browser tests", () => {
    expect(problemsWith("ci", CHANGED_OR_FULL, "inputs.full")).toEqual([
      "ci.yml: the job browser-demo does not run only with full, release:fix or changed browser tests",
    ]);
  });

  it("runs the full browser checks and pictures on Release or with release:fix", () => {
    expect(
      problemsWith("ci", `  demo-shots:\n    if: \${{ ${FULL} }}\n`, "  demo-shots:\n"),
    ).toEqual(["ci.yml: the job demo-shots does not run only with full or the label release:fix"]);
  });

  it("runs the required browser check for changed tests and when selection fails", () => {
    expect(
      problemsWith("ci", REQUIRED_BROWSER_NEEDS, "needs: [browser-demo, browser-examples]"),
    ).toEqual(["ci.yml: the job browser does not wait for the selection and both browser jobs"]);
    expect(problemsWith("ci", "needs.browser-test-changes.result != 'success' || ", "")).toEqual([
      "ci.yml: the job browser does not run for full CI, changed tests or a failed selection",
    ]);
    expect(
      problemsWith("ci", `!cancelled() && (${FULL} ||\n`, "!cancelled() && (false ||\n"),
    ).toEqual([
      "ci.yml: the job browser does not run for full CI, changed tests or a failed selection",
    ]);
  });
});

describe("the required browser check", () => {
  const workflow = readFileSync(
    new URL("../../../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const job = workflow.split("\n  browser:\n")[1]?.split("\n  demo-shots:\n")[0];
  const script = job?.match(/^ {8}run: \|\n((?: {10}.*\n)+)/m)?.[1];
  if (!script) throw new Error("The required browser check has no run script");

  it.each([
    { FULL: "false", SELECTION: "success", DEMO: "success", EXAMPLES: "skipped", status: 0 },
    { FULL: "false", SELECTION: "success", DEMO: "failure", EXAMPLES: "skipped", status: 1 },
    { FULL: "false", SELECTION: "failure", DEMO: "skipped", EXAMPLES: "skipped", status: 1 },
    { FULL: "false", SELECTION: "failure", DEMO: "success", EXAMPLES: "skipped", status: 1 },
    { FULL: "true", SELECTION: "skipped", DEMO: "success", EXAMPLES: "success", status: 0 },
    { FULL: "true", SELECTION: "skipped", DEMO: "success", EXAMPLES: "skipped", status: 1 },
    { FULL: "true", SELECTION: "skipped", DEMO: "failure", EXAMPLES: "success", status: 1 },
  ])(
    "exits with $status for full=$FULL, selection=$SELECTION, demo=$DEMO, examples=$EXAMPLES",
    ({ status, ...env }) => {
      const run = spawnSync("bash", ["-e", "-c", script], { env });
      expect(run.status).toBe(status);
    },
  );
});

describe("the label of the full CI in CONTRIBUTING.md", () => {
  it("is named in the section CI, and a mention in another section does not count", () => {
    expect(problemsWith("contributing", "The label `release:fix` runs", "The label runs")).toEqual([
      'CONTRIBUTING.md: the section "CI" does not name the label `release:fix` of ci.yml',
    ]);
  });

  it("needs the section CI", () => {
    expect(problemsWith("contributing", "## CI\n", "## Continuous integration\n")).toEqual([
      'CONTRIBUTING.md: has no section "CI" (## CI)',
    ]);
  });

  it("is checked by the name that ci.yml has now, so a rename of the label in ci.yml alone fails", () => {
    const changed = input();
    changed.ci = changed.ci.replaceAll("release:fix", "release:repair");
    expect(checkRelease(changed)).toContain(
      'CONTRIBUTING.md: the section "CI" does not name the label `release:repair` of ci.yml',
    );
  });

  it("needs a label in the conditions of ci.yml", () => {
    const changed = input();
    changed.ci = changed.ci.replaceAll(RELEASE_FIX, "false");
    expect(checkRelease(changed)).toContain(
      "ci.yml: no label that runs the full CI is found in the conditions of the jobs",
    );
  });
});

describe("the release-labels workflow (release-labels.yml)", () => {
  it("runs on a pull request only, not when it gets a label, and never with pull_request_target", () => {
    expect(problemsWith("labels", "reopened]", "reopened, labeled]")).toEqual([
      "release-labels.yml: is not started by a pull request only (opened, synchronize, reopened)",
    ]);
    expect(problemsWith("labels", "  pull_request:\n", "  pull_request_target:\n")).toEqual([
      "release-labels.yml: is not started by a pull request only (opened, synchronize, reopened)",
    ]);
  });

  it("lets the job that runs the code of the pull request only read", () => {
    expect(problemsWith("labels", "permissions: {}\n", "permissions:\n  contents: read\n")).toEqual(
      ["release-labels.yml: gives permissions to every job"],
    );
    expect(
      problemsWith(
        "labels",
        "      contents: read\n",
        "      contents: read\n      issues: write\n",
      ),
    ).toEqual([
      "release-labels.yml: the job detect, which runs the code of the pull request, can do more than read",
      "release-labels.yml: has write permissions other than those of the job label",
    ]);
    expect(problemsWith("labels", "          persist-credentials: false\n", "")).toEqual([
      "release-labels.yml: the job detect keeps the token in the checkout",
    ]);
  });

  it("lets the job that writes the labels run no code of the pull request, and not on a fork", () => {
    expect(
      problemsWith(
        "labels",
        "      - run: gh api",
        `      - uses: actions/checkout${PIN}\n      - run: gh api`,
      ),
    ).toEqual([
      "release-labels.yml: the job label checks out or runs an action: it must run no code of the pull request",
    ]);
    expect(
      problemsWith(
        "labels",
        "      pull-requests: write\n",
        "      pull-requests: write\n      contents: write\n",
      ),
    ).toEqual([
      "release-labels.yml: the job label can do more than set the labels (pull-requests: write)",
      "release-labels.yml: has write permissions other than those of the job label",
    ]);
    expect(
      problemsWith(
        "labels",
        "    if: github.event.pull_request.head.repo.full_name == github.repository\n",
        "",
      ),
    ).toEqual(["release-labels.yml: the job label runs on a pull request from a fork"]);
  });
});

describe("the publish workflow (publish.yml)", () => {
  it("is started on a tag only (by release.yml), and never by a push", () => {
    expect(problemsWith("publish", "on:\n", "on:\n  push:\n")).toEqual([
      "publish.yml: is started by something other than release.yml",
    ]);
    expect(problemsWith("publish", "    if: startsWith(github.ref, 'refs/tags/v')\n", "")).toEqual([
      "publish.yml: the job publish runs on something other than a tag",
    ]);
  });

  it("gives contents: write to the release job only, and id-token: write to the publish job only", () => {
    expect(problemsWith("publish", "      id-token: write\n", "      contents: write\n")).toEqual([
      "publish.yml: contents: write is given more than once",
      "publish.yml: the job publish cannot publish with npm's trusted publishing (id-token: write)",
      "publish.yml: the job publish has contents: write",
      "publish.yml: id-token: write is given more than once",
    ]);
  });

  it("publishes with npm's trusted publishing, not with a token or to GitHub Packages", () => {
    expect(
      problemsWith(
        "publish",
        "      id-token: write\n",
        "      id-token: write\n      packages: write\n",
      ),
    ).toEqual(["publish.yml: has a packages permission (GitHub Packages)"]);
    expect(
      problemsWith(
        "publish",
        PUBLISH_STEP,
        `${PUBLISH_STEP}        env:\n          NODE_AUTH_TOKEN: x\n`,
      ),
    ).toEqual(["publish.yml: publishes with a token, not with npm's trusted publishing"]);
  });

  it("publishes the tarball of scripts/pack-publish.mjs, whose package.json has only what a user needs", () => {
    expect(
      problemsWith(
        "publish",
        'node scripts/pack-publish.mjs "$RUNNER_TEMP/tarball"',
        'npm pack --pack-destination "$RUNNER_TEMP/tarball"',
      ),
    ).toEqual([
      "publish.yml: the job publish packs the tarball with something other than scripts/pack-publish.mjs",
    ]);
    expect(problemsWith("publish", PUBLISH_STEP, "      - run: npm publish\n")).toEqual([
      "publish.yml: the job publish publishes something other than the tarball of scripts/pack-publish.mjs",
    ]);
  });

  it("makes the Release after the publish job, from the tarball that job packed", () => {
    expect(problemsWith("publish", " --verify-tag", " --target main")).toEqual([
      "publish.yml: the job release has no --verify-tag",
      "publish.yml: the job release makes the Release with --target",
    ]);
  });

  it("writes the version of the tag with npm version before the build", () => {
    expect(problemsWith("publish", "      - run: bun run build\n", "")).toEqual([
      "publish.yml: npm version does not come before the build",
    ]);
    expect(problemsWith("publish", '[[ "$version" =~ ^[0-9]+\\.[0-9]+\\.[0-9]+$ ]]', "")).toEqual([
      expect.stringContaining("the version of the tag is not checked to be X.Y.Z"),
    ]);
  });
});

describe("the workflows", () => {
  it("pin every action to a commit", () => {
    expect(
      problemsWith("publish", `actions/upload-artifact${PIN}`, "actions/upload-artifact@v4"),
    ).toEqual(["actions/upload-artifact@v4 is not pinned to a commit"]);
    const changed = input();
    changed.actions = ["runs:\n  steps:\n    - uses: oven-sh/setup-bun@v2\n"];
    expect(checkRelease(changed)).toEqual(["oven-sh/setup-bun@v2 is not pinned to a commit"]);
  });
});

describe("the version in the repository", () => {
  it("is 0.0.0 in the published packages and none elsewhere: a release's version comes from its tag", () => {
    const changed = input();
    changed.packageJsons["packages/path2draw"] = '{ "version": "0.0.3" }';
    changed.packageJsons.demo = '{ "version": "0.0.0" }';
    expect(checkRelease(changed)).toEqual([
      "packages/path2draw/package.json has the version 0.0.3, not 0.0.0: a release's version comes from its tag",
      "demo/package.json has the version 0.0.0, not undefined: a release's version comes from its tag",
    ]);
  });
});

describe("docs/install.md", () => {
  it("has release-file URLs with the latest version of CHANGELOG.md, in the folder and in the file name", () => {
    expect(problemsWith("install", "v0.0.2/", "v0.0.1/")).toEqual([
      "docs/install.md: v0.0.1/path2draw-0.0.2.tgz is not of 0.0.2, the latest version of CHANGELOG.md",
    ]);
    expect(problemsWith("install", "https://github.com/", "")).toEqual([
      "docs/install.md has no URL of a release file",
    ]);
  });
});
