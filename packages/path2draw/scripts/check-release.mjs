// Checks the release: the shape of the release, publish, CI and release-labels workflows, the step that picks the
// next tag (run with a fake gh), the version in the repository (0.0.0: a release's version comes
// from its tag) and the version of the release files in docs/install.md.
//   node scripts/check-release.mjs
// checkRelease takes the texts of the files, and returns the problems.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WORKFLOWS = ".github/workflows";
const LOCAL_ACTIONS = ["./.github/actions/setup-bun", "./.github/actions/setup-playwright"];
/** The version of each package.json, by its folder: none for the ones that are not published. */
const VERSIONS = {
  "packages/path2draw": "0.0.0",
  demo: undefined,
  ".": undefined,
};
const SHA = "a".repeat(40);
/** The tags the fake gh gives, the bump, and what the step writes (or its exit code). */
const NEXT_TAG_CASES = [
  {
    what: "takes the next patch of the latest tag, by version and not by name",
    tags: ["1 v0.0.2", "2 v0.0.9", "3 v0.0.10", "4 v0.0.4"],
    output: "tag=v0.0.11\nexisting=\n",
  },
  {
    what: "gives v0.0.10 after v0.0.9, the tag that was never published",
    tags: ["1 v0.0.2", "2 v0.0.9"],
    output: "tag=v0.0.10\nexisting=\n",
  },
  {
    what: "takes minor when it is asked for",
    tags: ["1 v0.0.9"],
    bump: "minor",
    output: "tag=v0.1.0\nexisting=\n",
  },
  {
    what: "takes major when it is asked for",
    tags: ["1 v0.0.9"],
    bump: "major",
    output: "tag=v1.0.0\nexisting=\n",
  },
  { what: "starts at v0.0.1 when there is no tag", tags: [], output: "tag=v0.0.1\nexisting=\n" },
  {
    what: "names the tag this commit has already",
    tags: ["1 v0.0.9", `${SHA} v0.0.10`],
    output: "tag=v0.0.11\nexisting=v0.0.10\n",
  },
  {
    what: "refuses a bump that is not patch, minor or major",
    tags: ["1 v0.0.9"],
    bump: "v9.9.9",
    status: 1,
  },
];

/** The text of a job of a workflow, from its name to the next job. */
function job(workflow, name) {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  if (start === -1) return "";
  const next = workflow.slice(start + 1).search(/\n {2}[\w-]+:\n/);
  return workflow.slice(start, next === -1 ? undefined : start + 1 + next);
}

const triggers = (workflow) => workflow.split("\npermissions:")[0].split("\non:\n")[1] ?? "";
const count = (text, re) => text.match(re)?.length ?? 0;

const LEVELS = { none: 0, read: 1, write: 2 };

/**
 * The permissions of each block "permissions:" in `text` whose name is indented by `indent` spaces,
 * as [name, level] pairs (level 0 none, 1 read, 2 write). `permissions: {}` gives none.
 */
function permissionBlocks(text, indent) {
  const head = " ".repeat(indent);
  const line = String.raw`${head}  [\w-]+: \w+\n`;
  const blocks = [];
  for (const m of text.matchAll(
    new RegExp(String.raw`\n${head}permissions:(?: \{\})?\n((?:${line})*)`, "g"),
  )) {
    blocks.push(
      [...m[1].matchAll(/([\w-]+): (\w+)/g)].map(([, name, level]) => [name, LEVELS[level] ?? 0]),
    );
  }
  return blocks;
}

/**
 * What a job of ci.yml asks for (the workflow, and each of its jobs) and the job ci of release.yml
 * does not give (its own permissions, or else those of release.yml).
 */
function missingCiPermissions(release, ci) {
  const caller = job(release, "ci");
  const given = new Map(
    permissionBlocks(caller, 4)[0] ?? permissionBlocks(release.split("\njobs:\n")[0], 0)[0] ?? [],
  );
  const asked = [
    ...permissionBlocks(ci.split("\njobs:\n")[0], 0),
    ...permissionBlocks(ci.split("\njobs:\n")[1] ?? "", 4),
  ].flat();
  const missing = new Set();
  for (const [name, level] of asked) {
    if (level > (given.get(name) ?? 0)) {
      missing.add(`${name}: ${level === LEVELS.write ? "write" : "read"}`);
    }
  }
  return [...missing];
}

/** The script of the step "Pick the next tag" of the tag job of release.yml. */
export function nextTagStep(release) {
  const tag = job(release, "tag");
  const start = tag.indexOf("- name: Pick the next tag");
  if (start === -1) return "";
  const body = tag.slice(start).split("\n        run: |\n")[1] ?? "";
  return body.split("\n      - name:")[0].replace(/^ {10}/gm, "");
}

/** Runs the step with a gh that lists `tags` ("<sha> <tag>"), in a dry run. */
function pickNextTag(step, tags, bump = "patch") {
  const dir = mkdtempSync(join(tmpdir(), "next-tag-"));
  try {
    mkdirSync(join(dir, "bin"));
    writeFileSync(
      join(dir, "bin/gh"),
      `#!/bin/sh\nprintf '%s\\n' ${tags.map((t) => `'${t}'`).join(" ")}\n`,
    );
    chmodSync(join(dir, "bin/gh"), 0o755);
    writeFileSync(join(dir, "step.sh"), step);
    const run = spawnSync("bash", [join(dir, "step.sh")], {
      encoding: "utf8",
      env: {
        PATH: `${join(dir, "bin")}:${process.env.PATH}`,
        BUMP: bump,
        DRY_RUN: "true",
        GITHUB_SHA: SHA,
        GITHUB_REPOSITORY: "kmk2t/path2draw",
        GITHUB_OUTPUT: join(dir, "output"),
        GITHUB_STEP_SUMMARY: join(dir, "summary"),
        RUNNER_TEMP: dir,
      },
    });
    let output = "";
    try {
      output = readFileSync(join(dir, "output"), "utf8");
    } catch {
      // the step stopped before it wrote anything
    }
    return { status: run.status, stderr: run.stderr, output };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function checkReleaseWorkflow({ release, ci }, problems) {
  const need = (ok, what) => {
    if (!ok) problems.push(`release.yml: ${what}`);
  };
  const on = triggers(release);
  need(
    /^ {2}workflow_dispatch:\n/.test(on) &&
      !/^ {2}(push|pull_request|schedule|workflow_run):/m.test(on),
    "is not started by hand only (workflow_dispatch)",
  );
  need(
    /bump:\n(.*\n)*? {8}options: \[patch, minor, major\]\n {8}default: patch\n/.test(release),
    "bump is not patch, minor or major with patch by default",
  );
  need(
    /dry_run:\n(.*\n)*? {8}type: boolean\n {8}default: false\n/.test(release),
    "dry_run is not a boolean, false by default",
  );

  for (const name of ["guard", "ci", "tag"]) need(job(release, name) !== "", `has no job ${name}`);
  need(
    job(release, "ci").includes("uses: ./.github/workflows/ci.yml"),
    "the job ci does not run ci.yml",
  );
  need(/^ {2}workflow_call:$/m.test(triggers(ci)), "ci.yml cannot be called (workflow_call)");
  need(
    job(release, "guard").includes("github.ref != 'refs/heads/main' && !inputs.dry_run"),
    "the job guard does not stop a real release that is not from main",
  );
  need(job(release, "ci").includes("needs: guard"), "the job ci does not need guard");
  need(job(release, "tag").includes("needs: ci"), "the job tag does not need ci");

  need(
    /with:\n {6}full: true\n/.test(job(release, "ci")),
    "the job ci does not run the browser jobs of CI (full: true)",
  );
  for (const permission of missingCiPermissions(release, ci)) {
    need(
      false,
      `the job ci does not give ${permission}, which ci.yml asks for: Release would not start`,
    );
  }

  const tag = job(release, "tag");
  const make = tag.indexOf("- name: Make the tag, and start Publish on it");
  const makeStep = make === -1 ? "" : tag.slice(make);
  need(make !== -1, 'the job tag has no step "Make the tag, and start Publish on it"');
  need(
    /^- name: .*\n {8}if: \$\{\{ !inputs\.dry_run \}\}\n/.test(makeStep),
    "the tag is made in a dry run too",
  );
  need(
    makeStep.includes('-f "ref=refs/tags/$TAG" -f "sha=$GITHUB_SHA"'),
    "the tag is not made on this commit",
  );
  need(
    makeStep.includes('gh workflow run publish.yml --repo "$GITHUB_REPOSITORY" --ref "$TAG"'),
    "Publish is not started on the tag",
  );

  need(!/: write/.test(release.split("\njobs:\n")[0]), "gives write permissions to every job");
  need(count(release, /: write/g) === 2, "has write permissions other than those of the job tag");
  need(
    /permissions:\n {6}contents: write\n {6}actions: write\n/.test(tag),
    "the job tag cannot write the tag (contents) and start Publish (actions)",
  );

  const step = nextTagStep(release);
  need(step !== "", 'the job tag has no step "Pick the next tag"');
  if (step !== "") problems.push(...nextTagProblems(step));
}

/** The problems of each script of the step, kept: the same script gives the same problems. */
const nextTagRuns = new Map();

function nextTagProblems(step) {
  if (!nextTagRuns.has(step)) {
    const problems = [];
    for (const { what, tags, bump, output, status = 0 } of NEXT_TAG_CASES) {
      const run = pickNextTag(step, tags, bump);
      if (run.status !== status || (output !== undefined && run.output !== output)) {
        problems.push(
          `release.yml: the step "Pick the next tag" no longer ${what}: exit ${run.status}, ${JSON.stringify(run.output)} ${run.stderr.trim()}`,
        );
      }
    }
    nextTagRuns.set(step, problems);
  }
  return nextTagRuns.get(step);
}

function ciSection(contributing) {
  return contributing.match(/^## CI\n([\s\S]*?)(?=^## |(?![\s\S]))/m)?.[1] ?? "";
}

function ciLabels(ci) {
  const names = [...ci.matchAll(/labels\.\*\.name, '([^']+)'/g)].map((m) => m[1]);
  return [...new Set(names)];
}

function checkCiLabelsDocumented({ ci, contributing }, problems) {
  const labels = ciLabels(ci);
  if (labels.length === 0) {
    problems.push("ci.yml: no label that runs the full CI is found in the conditions of the jobs");
    return;
  }
  const section = ciSection(contributing);
  if (section === "") {
    problems.push('CONTRIBUTING.md: has no section "CI" (## CI)');
    return;
  }
  for (const label of labels) {
    if (!section.includes(`\`${label}\``)) {
      problems.push(
        `CONTRIBUTING.md: the section "CI" does not name the label \`${label}\` of ci.yml`,
      );
    }
  }
}

function checkCiWorkflow(input, problems) {
  const { ci } = input;
  checkCiLabelsDocumented(input, problems);
  const need = (ok, what) => {
    if (!ok) problems.push(`ci.yml: ${what}`);
  };
  const on = triggers(ci);
  need(
    on.includes("types: [opened, synchronize, reopened, labeled]"),
    "a pull request does not run it again when it gets a label (release:fix)",
  );
  need(!/^ {2}workflow_dispatch:/m.test(on), "can be run by hand");
  const releaseFix = "contains(github.event.pull_request.labels.*.name, 'release:fix')";
  const full = `inputs.full || ${releaseFix}`;
  need(
    job(ci, "browser-test-changes").includes(
      `\n    if: \${{ github.event_name == 'pull_request' && !inputs.full && !${releaseFix} }}\n`,
    ),
    "the job browser-test-changes does not skip full CI",
  );
  need(
    job(ci, "browser-demo").includes(
      `\n    if: \${{ !cancelled() && (${full} || needs.browser-test-changes.outputs.has-tests == 'true') }}\n`,
    ),
    "the job browser-demo does not run only with full, release:fix or changed browser tests",
  );
  for (const name of ["browser-examples", "demo-shots"]) {
    need(
      job(ci, name).includes(`\n    if: \${{ ${full} }}\n`),
      `the job ${name} does not run only with full or the label release:fix`,
    );
  }
  const browser = job(ci, "browser");
  need(
    browser.includes("\n    needs: [browser-test-changes, browser-demo, browser-examples]\n"),
    "the job browser does not wait for the selection and both browser jobs",
  );
  need(
    browser.includes(`
    if: >-
      \${{ !cancelled() && (${full} ||
        (github.event_name == 'pull_request' &&
          (needs.browser-test-changes.result != 'success' || needs.browser-test-changes.outputs.has-tests != 'false'))) }}
`),
    "the job browser does not run for full CI, changed tests or a failed selection",
  );
}

function checkLabelsWorkflow({ labels }, problems) {
  const need = (ok, what) => {
    if (!ok) problems.push(`release-labels.yml: ${what}`);
  };
  const on = triggers(labels);
  need(
    /^ {2}pull_request:\n/.test(on) &&
      on.includes("    types: [opened, synchronize, reopened]\n") &&
      !/^ {2}(?!pull_request:)[\w-]+:/m.test(on),
    "is not started by a pull request only (opened, synchronize, reopened)",
  );
  need(
    /\npermissions: \{\}\n/.test(labels.split("\njobs:\n")[0]),
    "gives permissions to every job",
  );
  const detect = job(labels, "detect");
  const label = job(labels, "label");
  need(
    /permissions:\n {6}contents: read\n {4}\w/.test(detect),
    "the job detect, which runs the code of the pull request, can do more than read",
  );
  need(
    detect.includes("persist-credentials: false"),
    "the job detect keeps the token in the checkout",
  );
  need(
    detect.includes("node packages/path2draw/scripts/release-labels.mjs"),
    "the job detect does not run scripts/release-labels.mjs",
  );
  need(
    /permissions:\n {6}pull-requests: write\n {4}\w/.test(label),
    "the job label can do more than set the labels (pull-requests: write)",
  );
  need(
    !label.includes("uses:"),
    "the job label checks out or runs an action: it must run no code of the pull request",
  );
  need(
    label.includes("github.event.pull_request.head.repo.full_name == github.repository"),
    "the job label runs on a pull request from a fork",
  );
  need(count(labels, /: write/g) === 1, "has write permissions other than those of the job label");
}

function checkPublishWorkflow({ publish }, problems) {
  const need = (ok, what) => {
    if (!ok) problems.push(`publish.yml: ${what}`);
  };
  const steps = job(publish, "publish");
  const release = job(publish, "release");
  need(
    triggers(publish) === "  workflow_dispatch:\n",
    "is started by something other than release.yml",
  );
  need(
    steps.includes("if: startsWith(github.ref, 'refs/tags/v')"),
    "the job publish runs on something other than a tag",
  );
  need(/needs: publish/.test(release), "the job release does not need publish");

  need(count(publish, /contents: write/g) === 1, "contents: write is given more than once");
  need(
    release.includes("contents: write"),
    "the job release cannot make the Release (contents: write)",
  );
  need(!release.includes("id-token:"), "the job release has an id-token permission");
  need(
    steps.includes("id-token: write"),
    "the job publish cannot publish with npm's trusted publishing (id-token: write)",
  );
  need(!steps.includes("contents: write"), "the job publish has contents: write");
  need(count(publish, /id-token: write/g) === 1, "id-token: write is given more than once");
  need(!publish.includes("packages:"), "has a packages permission (GitHub Packages)");
  need(
    !/NODE_AUTH_TOKEN|NPM_TOKEN/.test(publish),
    "publishes with a token, not with npm's trusted publishing",
  );
  need(!/: write/.test(publish.split("\njobs:\n")[0]), "gives write permissions to every job");

  for (const text of ["upload-artifact"]) {
    need(steps.includes(text), `the job publish has no ${text}`);
  }
  need(
    steps.includes('node scripts/pack-publish.mjs "$RUNNER_TEMP/tarball"') &&
      !/npm pack/.test(steps),
    "the job publish packs the tarball with something other than scripts/pack-publish.mjs",
  );
  need(
    steps.includes('npm publish "$RUNNER_TEMP/tarball/path2draw-$VERSION.tgz"') &&
      !/npm publish\s*$/m.test(steps),
    "the job publish publishes something other than the tarball of scripts/pack-publish.mjs",
  );
  for (const text of [
    "download-artifact",
    "gh release create",
    "gh release upload",
    "--clobber",
    "--verify-tag",
  ]) {
    need(release.includes(text), `the job release has no ${text}`);
  }
  need(!release.includes("--target"), "the job release makes the Release with --target");

  const check = steps.indexOf('[[ "$version" =~ ^[0-9]+\\.[0-9]+\\.[0-9]+$ ]]');
  const set = steps.indexOf(
    'npm version "$version" --no-git-tag-version --workspace packages/path2draw --no-workspaces-update',
  );
  need(
    check !== -1,
    "the version of the tag is not checked to be X.Y.Z (npm version also takes patch, major and the like)",
  );
  need(set > check, "npm version does not write the version of the tag after the check");
  need(set < steps.indexOf("bun run build"), "npm version does not come before the build");
  need(
    release.includes("needs.publish.outputs.version"),
    "the job release does not take the version of the job publish",
  );
}

function checkPins({ publish, release, ci, labels, actions }, problems) {
  for (const m of [publish, release, ci, labels, ...actions].join("\n").matchAll(/uses: (\S+)/g)) {
    if (LOCAL_ACTIONS.includes(m[1]) || m[1] === "./.github/workflows/ci.yml") continue;
    if (!/@[0-9a-f]{40}$/.test(m[1])) problems.push(`${m[1]} is not pinned to a commit`);
  }
}

function checkVersions({ packageJsons, install, changelog }, problems) {
  for (const [path, version] of Object.entries(VERSIONS)) {
    const actual = JSON.parse(packageJsons[path] ?? "{}").version;
    if (actual !== version) {
      problems.push(
        `${path}/package.json has the version ${actual}, not ${version}: a release's version comes from its tag`,
      );
    }
  }
  const latest = changelog.match(/^## \[(\d+\.\d+\.\d+)\]/m)?.[1];
  const urls = [
    ...install.matchAll(/https:\/\/github\.com\/kmk2t\/path2draw\/releases\/download\/(\S+)/g),
  ].map((m) => m[1]);
  if (urls.length === 0) problems.push("docs/install.md has no URL of a release file");
  for (const url of urls) {
    if (url !== `v${latest}/path2draw-${latest}.tgz`) {
      problems.push(
        `docs/install.md: ${url} is not of ${latest}, the latest version of CHANGELOG.md`,
      );
    }
  }
}

/**
 * @param {{ release: string, publish: string, ci: string, labels: string, actions: string[],
 *   packageJsons: Record<string, string>, install: string, changelog: string,
 *   contributing: string }} input the texts of
 *   the workflows, of the local actions, of the package.json of each folder, of docs/install.md and
 *   of CHANGELOG.md and of CONTRIBUTING.md
 * @returns {string[]} the problems
 */
export function checkRelease(input) {
  const problems = [];
  checkReleaseWorkflow(input, problems);
  checkCiWorkflow(input, problems);
  checkLabelsWorkflow(input, problems);
  checkPublishWorkflow(input, problems);
  checkPins(input, problems);
  checkVersions(input, problems);
  return problems;
}

function readRepository() {
  const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const repo = resolve(pkg, "../..");
  const read = (path) => readFileSync(join(repo, path), "utf8");
  return {
    release: read(`${WORKFLOWS}/release.yml`),
    publish: read(`${WORKFLOWS}/publish.yml`),
    ci: read(`${WORKFLOWS}/ci.yml`),
    labels: read(`${WORKFLOWS}/release-labels.yml`),
    actions: LOCAL_ACTIONS.map((path) => read(join(path, "action.yml"))),
    packageJsons: Object.fromEntries(
      Object.keys(VERSIONS).map((path) => [path, read(join(path, "package.json"))]),
    ),
    install: read("packages/path2draw/docs/install.md"),
    changelog: read("packages/path2draw/CHANGELOG.md"),
    contributing: read("CONTRIBUTING.md"),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkRelease(readRepository());
  if (problems.length > 0) {
    for (const p of problems) console.error(`NG ${p}`);
    process.exit(1);
  }
  console.log("OK release workflows and versions");
}
