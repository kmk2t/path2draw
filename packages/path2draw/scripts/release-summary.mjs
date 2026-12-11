// Shows what a release would ship, for the maintainer who picks the bump (patch, minor or major)
// of the Release workflow: the pull requests merged into main since the latest tag, grouped by
// the labels new-feature and breaking-change that CI set on them, what changed for users between
// the latest tag and main (compared as the check of the labels does), the tag each bump makes,
// and whether CHANGELOG.md names that version yet. It points to no bump: the maintainer picks it.
// It only reads (git and gh); it makes no tag and runs no workflow.
//   git fetch origin main --tags
//   node packages/path2draw/scripts/release-summary.mjs [--json]
// The next tag is worked out as the step "Pick the next tag" of release.yml does.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { LABEL_BREAKING, LABEL_FEATURE, readCommit, releaseLabels } from "./release-labels.mjs";

export { LABEL_BREAKING, LABEL_FEATURE };
export const BUMPS = ["patch", "minor", "major"];
const TAG = /^v(\d+)\.(\d+)\.(\d+)$/;
const WATCHED = [".github/workflows/release.yml", ".github/workflows/publish.yml"];

/**
 * The tag that release.yml makes: the latest vX.Y.Z by version, raised by the bump, or v0.0.1
 * when there is no tag.
 * @param {string[]} tags the names of the tags
 * @param {string} bump patch, minor or major
 */
export function nextTag(tags, bump) {
  const latest = latestTag(tags);
  if (latest === undefined) return "v0.0.1";
  const [major, minor, patch] = parse(latest);
  if (bump === "major") return `v${major + 1}.0.0`;
  if (bump === "minor") return `v${major}.${minor + 1}.0`;
  if (bump === "patch") return `v${major}.${minor}.${patch + 1}`;
  throw new Error(`bump is patch, minor or major (${bump})`);
}

/** @param {string[]} tags @returns {string | undefined} the latest vX.Y.Z by version */
export function latestTag(tags) {
  const versions = tags.filter((tag) => TAG.test(tag));
  versions.sort((a, b) => {
    const [x, y] = [parse(a), parse(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  return versions.at(-1);
}

function parse(tag) {
  return (TAG.exec(tag) ?? []).slice(1).map(Number);
}

/**
 * Puts each commit with the pull request whose merge commit it is, and groups them by label.
 * A pull request with both labels is breaking. A commit of no pull request is "direct".
 * @param {{ sha: string, subject: string }[]} commits the commits since the latest tag
 * @param {{ number: number, title: string, url: string, labels: { name: string }[],
 *   mergeCommit: { oid: string } | null }[]} prs merged pull requests
 */
export function classify(commits, prs) {
  const bySha = new Map(prs.filter((pr) => pr.mergeCommit).map((pr) => [pr.mergeCommit?.oid, pr]));
  const groups = { breaking: [], feature: [], other: [], direct: [] };
  for (const commit of commits) {
    const pr = bySha.get(commit.sha);
    if (pr === undefined) {
      groups.direct.push({ sha: commit.sha, title: commit.subject });
      continue;
    }
    const labels = pr.labels.map((label) => label.name).sort();
    const entry = { number: pr.number, title: pr.title, url: pr.url, labels };
    if (labels.includes(LABEL_BREAKING)) groups.breaking.push(entry);
    else if (labels.includes(LABEL_FEATURE)) groups.feature.push(entry);
    else groups.other.push(entry);
  }
  return groups;
}

/** How many pull requests and commits came in, by label. It points to no bump. */
export function counts(groups) {
  const total = Object.values(groups).reduce((sum, list) => sum + list.length, 0);
  if (total === 0) return "nothing was merged since the latest tag";
  return [
    `${groups.breaking.length} ${LABEL_BREAKING}`,
    `${groups.feature.length} ${LABEL_FEATURE}`,
    `${groups.other.length} with no release label`,
    `${groups.direct.length} commit(s) of no pull request`,
  ].join(", ");
}

/**
 * What CHANGELOG.md says: its latest version and whether [Unreleased] has any text.
 * @param {string} changelog the text of packages/path2draw/CHANGELOG.md
 */
export function readChangelog(changelog) {
  const lines = changelog.split("\n");
  const start = lines.findIndex((line) => /^## \[Unreleased\]/i.test(line));
  let unreleased = false;
  if (start !== -1) {
    const end = lines.findIndex((line, i) => i > start && /^## /.test(line));
    unreleased = lines.slice(start + 1, end === -1 ? undefined : end).some((l) => l.trim() !== "");
  }
  const latest = changelog.match(/^## \[(\d+\.\d+\.\d+)\]/m)?.[1];
  return { latest, unreleased };
}

/**
 * @param {{ repo: string, commit: string, latest: string | undefined,
 *   next: Record<string, string>, groups: ReturnType<typeof classify>,
 *   changelog: ReturnType<typeof readChangelog>, workflows: Record<string, string[]>,
 *   compared?: ReturnType<typeof releaseLabels> }} result
 */
export function render(result) {
  const { groups, next, changelog } = result;
  const out = [
    `${result.repo}, origin/main at ${result.commit.slice(0, 7)}`,
    `latest tag: ${result.latest ?? "none (the first release)"}`,
    `next tag: ${BUMPS.map((b) => `${b} → ${next[b]}`).join(", ")}`,
    `came in: ${counts(groups)}. The maintainer picks the bump.`,
  ];
  const named = BUMPS.find((b) => next[b] === `v${changelog.latest}`);
  out.push(
    named
      ? `CHANGELOG.md on main: [${changelog.latest}] is ready for bump=${named}`
      : `CHANGELOG.md on main: the latest version is ${changelog.latest ?? "none"} and [Unreleased] ${changelog.unreleased ? "has text" : "is empty"}; name the chosen version there before the release`,
  );
  for (const [file, commits] of Object.entries(result.workflows)) {
    out.push(`changed since ${result.latest}: ${file} (${commits.join(", ")})`);
  }
  const sections = [
    ["breaking", `Breaking changes (${LABEL_BREAKING})`],
    ["feature", `New features (${LABEL_FEATURE})`],
    ["other", "Other pull requests (no release label)"],
    ["direct", "Commits of no pull request"],
  ];
  for (const [key, title] of sections) {
    const items = groups[key];
    if (items.length === 0) continue;
    out.push("", `## ${title}: ${items.length}`);
    for (const item of items) {
      if (key === "direct") {
        out.push(`- ${item.sha.slice(0, 7)} ${item.title}`);
        continue;
      }
      const others = item.labels.filter((l) => l !== LABEL_FEATURE && l !== LABEL_BREAKING);
      const also =
        key === "breaking" && item.labels.includes(LABEL_FEATURE) ? " (+ new-feature)" : "";
      const tail = others.length > 0 ? ` [${others.join(", ")}]` : "";
      out.push(`- #${item.number} ${item.title}${also}${tail}`, `  ${item.url}`);
    }
  }
  const compared = result.compared;
  if (compared) {
    out.push("", `## What changed for users since ${result.latest}, compared directly`);
    for (const change of compared.changes) {
      out.push(`- ${change.label ? `[${change.label}] ` : ""}${change.text}`);
    }
    if (compared.changes.length === 0) out.push("- nothing that the check of the labels compares");
    for (const note of compared.notes) out.push(`- note: ${note}`);
  }
  return `${out.join("\n")}\n`;
}

function run(command, args) {
  return execFileSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
}

/** Reads the repository (the current directory) and returns what render takes. */
function summarize() {
  const ref = "origin/main";
  const remote = run("git", ["ls-remote", "--tags", "origin", "refs/tags/v*"]);
  /** @type {Map<string, string>} the commit of each tag (an annotated tag's commit is "^{}") */
  const tagSha = new Map();
  for (const line of remote.split("\n").filter(Boolean)) {
    const [sha, tagRef] = line.split("\t");
    const name = tagRef.replace("refs/tags/", "");
    if (name.endsWith("^{}")) tagSha.set(name.slice(0, -3), sha);
    else if (!tagSha.has(name)) tagSha.set(name, sha);
  }
  const latest = latestTag([...tagSha.keys()]);
  const range = latest ? `${tagSha.get(latest)}..${ref}` : ref;
  let log;
  try {
    log = run("git", ["log", "--first-parent", "--format=%H%x09%s", range]);
  } catch {
    throw new Error(`git log ${range} failed: run git fetch origin main --tags first`);
  }
  const commits = log
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [sha, ...subject] = line.split("\t");
      return { sha, subject: subject.join("\t") };
    });
  const prs =
    commits.length === 0
      ? []
      : JSON.parse(
          run("gh", [
            "pr",
            "list",
            "--state",
            "merged",
            "--base",
            "main",
            "--limit",
            "500",
            "--json",
            "number,title,url,labels,mergeCommit",
          ]),
        );
  const workflows = {};
  if (latest) {
    for (const file of WATCHED) {
      const changed = run("git", ["log", "--format=%h", range, "--", file]);
      if (changed) workflows[file] = changed.split("\n");
    }
  }
  return {
    repo: run("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]),
    commit: run("git", ["rev-parse", ref]),
    latest,
    next: Object.fromEntries(BUMPS.map((b) => [b, nextTag([...tagSha.keys()], b)])),
    groups: classify(commits, prs),
    changelog: readChangelog(run("git", ["show", `${ref}:packages/path2draw/CHANGELOG.md`])),
    workflows,
    compared: latest ? releaseLabels(readCommit(tagSha.get(latest)), readCommit(ref)) : undefined,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = summarize();
  if (process.argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
  else process.stdout.write(render(result));
}
